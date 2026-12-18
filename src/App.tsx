import React, { Suspense, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "./lib/firebase";
import {
  acceptTeamInvite,
  addCommentReply,
  addSceneComment,
  createEncryptedShare,
  createFolder,
  createTeam,
  createTeamInvite,
  deleteCloudScene,
  deleteFolder,
  ensureUserAndPersonalTeam,
  listCommentReplies,
  listFolders,
  listScenes,
  listSceneComments,
  listSceneVersions,
  listStarredSceneIds,
  listTeamLibraries,
  listTeamMembers,
  loadCloudSceneData,
  loadEncryptedShare,
  moveSceneToFolder,
  resolveSceneComment,
  saveCloudScene,
  saveSceneVersion,
  saveTeamLibrary,
  signInWithGoogle,
  signOutUser,
  toggleSceneStar,
  updateTeamMemberRole,
  type UserMembershipEntry,
} from "./lib/cloudWorkspace";
import {
  CaptureUpdateAction,
  type CanvasAppState,
  type CanvasBinaryFiles,
  type CanvasElement,
  type CanvasImperativeAPI,
  type CanvasLibraryItems,
  type CanvasSocketId,
  MainMenu,
  SketchCanvas,
  WelcomeScreen,
  THEME,
  UserIdleState,
  extractSearchText,
  generateThumbnailSvg,
  getNonDeletedElements,
  getSyncableElements,
  hashElementsVersion,
  isUnnormalizedLinearElement,
  loadLibraryFromBlob,
  normalizeLinearElements,
  orderSlides,
  reconcileElements,
  restoreElements,
  restoreLibraryItems,
} from "./lib/canvasAdapter";
import {
  GUEST_SCRATCHPAD_ID,
  getLocalScene,
  getSavedPersonalLibrary,
  getSavedThemePreference,
  listDirtyLocalScenes,
  saveLocalScene,
  savePersonalLibrary,
  saveThemePreference,
} from "./lib/localDb";
import { buildEncryptedLink, generateEncryptionKeyString, parseHashKey } from "./lib/crypto";
import { EncryptedRoomClient, pickPeerColor, type RoomPeerInfo } from "./lib/roomClient";
import type {
  ActivePanel,
  CanvasComment,
  Folder,
  SceneMeta,
  SceneVersion,
  TeamLibrary,
  TeamMember,
  TeamRole,
  ThemePreference,
} from "./types/studio";
import { TopStudioBar } from "./components/TopStudioBar";
import { WorkspaceSidebar } from "./components/WorkspaceSidebar";
import { LibrariesDrawer } from "./components/LibrariesDrawer";
import { PresentationOverlay, SlidesDrawer } from "./components/SlidesAndPresentation";
import { CommentsDrawer, CommentsOverlay } from "./components/CommentsPanel";
import { HistoryDrawer } from "./components/HistoryDrawer";
import { OfflineIndicator } from "./components/PWAInstallUI";

const AiStudioModal = React.lazy(() =>
  import("./components/AiStudioModal").then((m) => ({ default: m.AiStudioModal }))
);
const ShareAndTeamModal = React.lazy(() =>
  import("./components/ShareAndTeamModal").then((m) => ({ default: m.ShareAndTeamModal }))
);
const ExportModal = React.lazy(() =>
  import("./components/ExportModal").then((m) => ({ default: m.ExportModal }))
);
const AboutModal = React.lazy(() =>
  import("./components/AboutModal").then((m) => ({ default: m.AboutModal }))
);

const CANVAS_UI_OPTIONS: React.ComponentProps<typeof SketchCanvas>["UIOptions"] = {
  canvasActions: {
    toggleTheme: null,
    loadScene: false,
    export: false,
    saveToActiveFile: false,
  },
};

function getFrameSignature(elements: readonly CanvasElement[]): string {
  return elements
    .filter((el) => !el.isDeleted && (el.type === "frame" || el.type === "magicframe"))
    .map((el) => `${el.id}:${"name" in el && typeof el.name === "string" ? el.name : ""}`)
    .join("|");
}

function buildCloudDigest(
  title: string,
  slideOrder: string[],
  hiddenSlideIds: string[],
  elements: readonly CanvasElement[],
  viewBackgroundColor?: string,
  gridModeEnabled?: boolean
): string {
  return `${title}|${viewBackgroundColor || ""}|${Boolean(gridModeEnabled)}|${slideOrder.join(",")}|${hiddenSlideIds.join(",")}|${elements.length}|${hashElementsVersion(elements)}`;
}

interface StudioCanvasChildrenProps {
  onOpenExport: () => void;
  onOpenAi: () => void;
  onOpenAbout: () => void;
}

const StudioCanvasChildren = React.memo<StudioCanvasChildrenProps>(
  ({ onOpenExport, onOpenAi, onOpenAbout }) => (
    <>
      <MainMenu>
        <MainMenu.DefaultItems.ClearCanvas />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
        <MainMenu.Separator />
        <MainMenu.Item onSelect={onOpenExport}>
          Export PNG / SVG / PDF Deck
        </MainMenu.Item>
        <MainMenu.Item onSelect={onOpenAi}>
          AI & Mermaid Studio
        </MainMenu.Item>
        <MainMenu.Item onSelect={onOpenAbout}>
          About & Licenses
        </MainMenu.Item>
      </MainMenu>
      <WelcomeScreen>
        <WelcomeScreen.Hints.ToolbarHint />
        <WelcomeScreen.Hints.MenuHint />
        <WelcomeScreen.Center>
          <WelcomeScreen.Center.Heading>
            Sketch freely · Sync locally · Collaborate live
          </WelcomeScreen.Center.Heading>
        </WelcomeScreen.Center>
      </WelcomeScreen>
    </>
  )
);
StudioCanvasChildren.displayName = "StudioCanvasChildren";

export default function App() {
  const [canvasAPI, setCanvasAPI] = useState<CanvasImperativeAPI | null>(null);
  const canvasAPIRef = useRef<CanvasImperativeAPI | null>(null);
  const handleCanvasAPI = useCallback((api: CanvasImperativeAPI) => {
    canvasAPIRef.current = api;
    setCanvasAPI((prev) => (prev === api ? prev : api));
  }, []);

  // Theme state
  const [themePref, setThemePref] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  // Auth & Workspace state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [memberships, setMemberships] = useState<UserMembershipEntry[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [scenes, setScenes] = useState<SceneMeta[]>([]);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamLibraries, setTeamLibraries] = useState<TeamLibrary[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [hasScratchpadToMigrate, setHasScratchpadToMigrate] = useState(false);

  // Active scene state
  const [activeSceneId, setActiveSceneId] = useState<string>(GUEST_SCRATCHPAD_ID);
  const [sceneTitle, setSceneTitle] = useState<string>("Untitled Sketch");
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [slideOrder, setSlideOrder] = useState<string[]>([]);
  const [hiddenSlideIds, setHiddenSlideIds] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<
    "saved" | "saving" | "local" | "offline" | "readonly"
  >("local");
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [shareBannerTitle, setShareBannerTitle] = useState<string | null>(null);

  // UI panels & overlays (start collapsed on phone screens so canvas gets full viewport)
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );
  const [activePanel, setActivePanel] = useState<ActivePanel>("none");
  const [elementsSnapshot, setElementsSnapshot] = useState<readonly CanvasElement[]>([]);
  const [versions, setVersions] = useState<SceneVersion[]>([]);
  const [comments, setComments] = useState<CanvasComment[]>([]);
  const [selectedCommentId, setSelectedCommentId] = useState<string | null>(null);
  const [placingPin, setPlacingPin] = useState(false);
  const [pendingPin, setPendingPin] = useState<{
    elementId: string | null;
    x: number;
    y: number;
  } | null>(null);
  const [pendingPinText, setPendingPinText] = useState("");
  const [viewportTick, setViewportTick] = useState(0);

  // Presentation state
  const [presenting, setPresenting] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [laserActive, setLaserActive] = useState(false);

  // Live Collaboration Room state
  const roomClientRef = useRef<EncryptedRoomClient | null>(null);
  const [isRoomActive, setIsRoomActive] = useState(false);
  const [roomLink, setRoomLink] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<"connecting" | "connected" | "disconnected">(
    "disconnected"
  );
  const [roomPeers, setRoomPeers] = useState<RoomPeerInfo[]>([]);
  const [followingPeerUid, setFollowingPeerUid] = useState<string | null>(null);

  // Refs to prevent echo loops & redundant writes
  const isRemoteUpdateRef = useRef(false);
  const didInitialLoadRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const librarySaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLocalSaveFnRef = useRef<(() => void) | null>(null);
  const pendingCloudSaveFnRef = useRef<(() => void) | null>(null);
  const viewportRafRef = useRef<number | null>(null);
  const lastCloudDigestRef = useRef<string>("");
  const lastFrameSignatureRef = useRef<string>("");
  const lastAutosaveVersionRef = useRef<number>(Date.now());
  const uploadedFileIdsRef = useRef<Set<string>>(new Set());
  const currentChunkCountRef = useRef<number>(1);
  const lastThumbSvgRef = useRef<string>("");
  const lastThumbAtRef = useRef<number>(0);
  const toastMessageRef = useRef<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    toastMessageRef.current = msg;
    setToastMsg(msg);
    setTimeout(() => {
      if (toastMessageRef.current === msg) {
        setToastMsg(null);
      }
    }, 3500);
  }, []);

  // Resolve active team membership & permissions
  const activeMembership = useMemo(
    () => memberships.find((m) => m.teamId === activeTeamId) || null,
    [memberships, activeTeamId]
  );
  const activeTeamName = activeMembership?.teamName || "Local Workspace";
  const activeTeamRole: TeamRole = activeMembership?.role || "owner";
  const isCloudScene = activeSceneId !== GUEST_SCRATCHPAD_ID && !shareBannerTitle;
  const canEdit =
    !readOnlyMode && (!isCloudScene || activeTeamRole === "owner" || activeTeamRole === "editor");

  // Compute dark mode from preference + OS
  const isDark = themePref === "dark" || (themePref === "system" && systemDark);

  // Mutable state refs for stable canvas event handlers
  const saveStatusRef = useRef(saveStatus);
  saveStatusRef.current = saveStatus;
  const readOnlyModeRef = useRef(readOnlyMode);
  readOnlyModeRef.current = readOnlyMode;
  const sceneTitleRef = useRef(sceneTitle);
  sceneTitleRef.current = sceneTitle;
  const slideOrderRef = useRef(slideOrder);
  slideOrderRef.current = slideOrder;
  const hiddenSlideIdsRef = useRef(hiddenSlideIds);
  hiddenSlideIdsRef.current = hiddenSlideIds;
  const activeSceneIdRef = useRef(activeSceneId);
  activeSceneIdRef.current = activeSceneId;
  const userRef = useRef(user);
  userRef.current = user;
  const activeTeamIdRef = useRef(activeTeamId);
  activeTeamIdRef.current = activeTeamId;
  const activeTeamRoleRef = useRef(activeTeamRole);
  activeTeamRoleRef.current = activeTeamRole;
  const activeFolderIdRef = useRef(activeFolderId);
  activeFolderIdRef.current = activeFolderId;
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const isRoomActiveRef = useRef(isRoomActive);
  isRoomActiveRef.current = isRoomActive;
  const followingPeerUidRef = useRef(followingPeerUid);
  followingPeerUidRef.current = followingPeerUid;
  const placingPinRef = useRef(placingPin);
  placingPinRef.current = placingPin;
  const isCloudSceneRef = useRef(isCloudScene);
  isCloudSceneRef.current = isCloudScene;
  const presentingRef = useRef(presenting);
  presentingRef.current = presenting;
  const commentsCountRef = useRef(comments.length);
  commentsCountRef.current = comments.length;

  const setSaveStatusSafe = useCallback(
    (next: "saved" | "saving" | "local" | "offline" | "readonly") => {
      if (saveStatusRef.current !== next) {
        saveStatusRef.current = next;
        setSaveStatus(next);
      }
    },
    []
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    getSavedThemePreference().then(setThemePref);
    return () => mq.removeEventListener("change", listener);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  const handleCycleTheme = () => {
    const order: ThemePreference[] = ["system", "light", "dark"];
    const next = order[(order.indexOf(themePref) + 1) % order.length];
    setThemePref(next);
    saveThemePreference(next);
  };

  // Computed ordered presentation slides
  const slides = useMemo(
    () => orderSlides(elementsSnapshot, slideOrder, hiddenSlideIds),
    [elementsSnapshot, slideOrder, hiddenSlideIds]
  );

  // Load team resources when activeTeamId changes
  const refreshTeamData = useCallback(
    async (teamId: string, currentUid: string) => {
      setLoadingWorkspace(true);
      try {
        const [flds, scns, stars, members, libs] = await Promise.all([
          listFolders(teamId),
          listScenes(teamId),
          listStarredSceneIds(currentUid),
          listTeamMembers(teamId),
          listTeamLibraries(teamId),
        ]);
        setFolders(flds);
        setScenes(scns);
        setStarredIds(stars);
        setTeamMembers(members);
        setTeamLibraries(libs);
      } catch (err) {
        console.error(err);
        showToast("Could not refresh workspace data.");
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [showToast]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          const { profile, memberships: initialMemberships } =
            await ensureUserAndPersonalTeam(nextUser);
          let nextMemberships = initialMemberships;

          // Check URL for team invite
          const params = new URLSearchParams(window.location.search);
          const inviteId = params.get("invite");
          let joinedTeamId: string | null = null;
          if (inviteId) {
            try {
              const joined = await acceptTeamInvite(nextUser, inviteId);
              if (!nextMemberships.some((m) => m.teamId === joined.teamId)) {
                nextMemberships = [...nextMemberships, joined];
              }
              joinedTeamId = joined.teamId;
              const nextUrl = new URL(window.location.href);
              nextUrl.searchParams.delete("invite");
              nextUrl.searchParams.delete("joinTeam");
              window.history.replaceState(
                {},
                "",
                `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
              );
              showToast(`Joined team "${joined.teamName}" as ${joined.role}`);
            } catch (invErr) {
              showToast(invErr instanceof Error ? invErr.message : "Could not accept invite.");
            }
          }

          setMemberships(nextMemberships);
          const chosenTeamId =
            joinedTeamId || profile.defaultTeamId || nextMemberships[0]?.teamId || null;

          if (chosenTeamId) {
            setActiveTeamId(chosenTeamId);
            await refreshTeamData(chosenTeamId, nextUser.uid);
          }

          const scratchpad = await getLocalScene(GUEST_SCRATCHPAD_ID);
          if (
            scratchpad &&
            !scratchpad.migratedToCloudId &&
            getNonDeletedElements(scratchpad.elements).length > 0
          ) {
            setHasScratchpadToMigrate(true);
          }
        } catch (err) {
          console.error(err);
        }
      } else {
        setMemberships([]);
        setActiveTeamId(null);
        setFolders([]);
        setScenes([]);
        setTeamMembers([]);
        setTeamLibraries([]);
        setHasScratchpadToMigrate(false);
      }
    });
    return unsub;
  }, [refreshTeamData, showToast]);

  // Helper to apply scene elements into the canvas without triggering echo saves
  const loadIntoCanvas = useCallback(
    (
      elements: readonly CanvasElement[],
      files: CanvasBinaryFiles,
      resetHistory = true,
      appStateExtras?: { viewBackgroundColor?: string; gridModeEnabled?: boolean }
    ) => {
      const api = canvasAPIRef.current || canvasAPI;
      if (!api) return;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (localSaveTimerRef.current) {
        clearTimeout(localSaveTimerRef.current);
        localSaveTimerRef.current = null;
      }
      pendingLocalSaveFnRef.current = null;
      pendingCloudSaveFnRef.current = null;
      isRemoteUpdateRef.current = true;
      const restored = normalizeLinearElements(restoreElements(elements, null));
      const hasBg = Boolean(appStateExtras?.viewBackgroundColor);
      const hasGrid = typeof appStateExtras?.gridModeEnabled === "boolean";
      if (hasBg || hasGrid) {
        api.updateScene({
          elements: restored,
          appState: {
            ...(hasBg ? { viewBackgroundColor: appStateExtras!.viewBackgroundColor! } : {}),
            ...(hasGrid ? { gridModeEnabled: appStateExtras!.gridModeEnabled! } : {}),
          } as Parameters<typeof api.updateScene>[0]["appState"],
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      } else {
        api.updateScene({
          elements: restored,
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      }
      if (files && Object.keys(files).length > 0) {
        api.addFiles(Object.values(files));
      }
      if (resetHistory) {
        api.history.clear();
      }
      lastFrameSignatureRef.current = getFrameSignature(restored);
      setElementsSnapshot(restored);
      setTimeout(() => {
        isRemoteUpdateRef.current = false;
      }, 40);
    },
    [canvasAPI]
  );

  // Join an encrypted live room
  const connectToLiveRoom = useCallback(
    async (roomId: string, keyString: string, broadcastInitialOnOpen = false) => {
      const api = canvasAPIRef.current || canvasAPI;
      if (!api) return;
      if (roomClientRef.current) {
        roomClientRef.current.disconnect();
      }

      const currentUser = userRef.current;
      const peerUid = currentUser?.uid || `guest_${crypto.randomUUID().slice(0, 8)}`;
      const peerName = currentUser?.displayName || "Guest Sketcher";
      const peerColor = pickPeerColor(peerUid);

      const client = new EncryptedRoomClient(roomId, keyString, peerUid, peerName, peerColor, {
        onRemoteElements: (remoteEls) => {
          const activeApi = canvasAPIRef.current;
          if (!activeApi) return;
          isRemoteUpdateRef.current = true;
          const localEls = activeApi.getSceneElementsIncludingDeleted();
          const merged = normalizeLinearElements(
            reconcileElements(
              localEls as Parameters<typeof reconcileElements>[0],
              remoteEls as unknown as Parameters<typeof reconcileElements>[1],
              activeApi.getAppState()
            )
          );
          activeApi.updateScene({
            elements: merged,
            captureUpdate: CaptureUpdateAction.NEVER,
          });
          const frameSig = getFrameSignature(merged);
          if (frameSig !== lastFrameSignatureRef.current) {
            lastFrameSignatureRef.current = frameSig;
            setElementsSnapshot(merged);
          }
          setTimeout(() => {
            isRemoteUpdateRef.current = false;
          }, 30);
        },
        onRemoteFiles: (remoteFiles) => {
          canvasAPIRef.current?.addFiles(remoteFiles);
        },
        onCanvasCollaboratorsChange: (collaborators, peerViewports) => {
          const activeApi = canvasAPIRef.current;
          if (!activeApi) return;
          activeApi.updateScene({
            collaborators,
            captureUpdate: CaptureUpdateAction.NEVER,
          });
          const followUid = followingPeerUidRef.current;
          if (followUid) {
            const vp = peerViewports.get(followUid);
            if (vp) {
              activeApi.updateScene({
                appState: {
                  scrollX: vp.scrollX,
                  scrollY: vp.scrollY,
                  zoom: { value: vp.zoom as CanvasAppState["zoom"]["value"] },
                },
                captureUpdate: CaptureUpdateAction.NEVER,
              });
            } else {
              const target = collaborators.get(followUid as CanvasSocketId);
              if (target?.pointer) {
                const appState = activeApi.getAppState();
                activeApi.updateScene({
                  appState: {
                    scrollX: -target.pointer.x + appState.width / (2 * appState.zoom.value),
                    scrollY: -target.pointer.y + appState.height / (2 * appState.zoom.value),
                  },
                  captureUpdate: CaptureUpdateAction.NEVER,
                });
              }
            }
          }
        },
        onPeersChange: (peers) => setRoomPeers(peers),
        onStatusChange: (status) => setRoomStatus(status),
        onError: (errMsg) => {
          roomClientRef.current = null;
          setIsRoomActive(false);
          setRoomLink(null);
          setRoomPeers([]);
          setFollowingPeerUid(null);
          canvasAPIRef.current?.updateScene({
            collaborators: new Map(),
            captureUpdate: CaptureUpdateAction.NEVER,
          });
          showToast(errMsg);
        },
      });

      roomClientRef.current = client;
      setIsRoomActive(true);
      const link = buildEncryptedLink("room", roomId, keyString);
      setRoomLink(link);
      window.history.replaceState({}, "", link);

      await client.connect(
        broadcastInitialOnOpen
          ? getSyncableElements(api.getSceneElementsIncludingDeleted())
          : [],
        broadcastInitialOnOpen ? api.getFiles() : {},
        broadcastInitialOnOpen,
        () => ({
          elements: getSyncableElements(api.getSceneElementsIncludingDeleted()),
          files: api.getFiles(),
        })
      );
    },
    [canvasAPI, showToast]
  );

  // Initial load from URL (?share=..., ?room=..., #addLibrary=...) or IndexedDB scratchpad (runs once when API mounts)
  useEffect(() => {
    if (!canvasAPI || didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    let cancelled = false;

    const init = async () => {
      // Restore saved personal shape libraries from IndexedDB
      try {
        const savedLib = await getSavedPersonalLibrary<CanvasLibraryItems[number]>();
        if (!cancelled && Array.isArray(savedLib) && savedLib.length > 0) {
          await canvasAPI.updateLibrary({
            libraryItems: restoreLibraryItems(savedLib, "published"),
            merge: true,
          });
        }
      } catch {
        // Ignore corrupt cached personal library
      }

      const params = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const shareId = params.get("share");
      const roomId = params.get("room");
      const hashKey = parseHashKey(window.location.hash);
      const addLibraryUrl = hashParams.get("addLibrary") || params.get("addLibrary");

      if (addLibraryUrl && /^https:\/\//i.test(addLibraryUrl)) {
        try {
          const resp = await fetch(addLibraryUrl);
          if (resp.ok) {
            const blob = await resp.blob();
            const items = await loadLibraryFromBlob(blob);
            if (!cancelled && items.length > 0) {
              await canvasAPI.updateLibrary({
                libraryItems: items,
                merge: true,
                openLibraryMenu: true,
              });
              showToast(`Imported ${items.length} library items into your library.`);
            }
          }
        } catch {
          showToast("Could not load external library URL.");
        } finally {
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.delete("addLibrary");
          const nextHashParams = new URLSearchParams(nextUrl.hash.replace(/^#/, ""));
          nextHashParams.delete("addLibrary");
          nextHashParams.delete("token");
          const nextHash = nextHashParams.toString();
          nextUrl.hash = nextHash ? `#${nextHash}` : "";
          window.history.replaceState(
            {},
            "",
            `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
          );
        }
      }

      if (shareId && hashKey) {
        try {
          const shared = await loadEncryptedShare(shareId, hashKey);
          if (cancelled) return;
          setReadOnlyMode(true);
          setShareBannerTitle(shared.title);
          setSceneTitle(shared.title);
          setSaveStatusSafe("readonly");
          loadIntoCanvas(shared.elements, shared.files, true);
          canvasAPI.scrollToContent(shared.elements, { fitToViewport: true });
          return;
        } catch (err) {
          showToast(err instanceof Error ? err.message : "Could not decrypt share link.");
        }
      }

      if (roomId && hashKey) {
        if (cancelled) return;
        setActiveSceneId(GUEST_SCRATCHPAD_ID);
        setSceneTitle("Live Room");
        setSlideOrder([]);
        setHiddenSlideIds([]);
        loadIntoCanvas([], {}, true);
        setSaveStatusSafe("local");
        await connectToLiveRoom(roomId, hashKey, false);
        return;
      }

      const scratch = await getLocalScene(GUEST_SCRATCHPAD_ID);
      if (!cancelled && scratch) {
        setActiveSceneId(GUEST_SCRATCHPAD_ID);
        setSceneTitle(scratch.title || "Untitled Sketch");
        setSlideOrder(scratch.slideOrder || []);
        setHiddenSlideIds(scratch.hiddenSlideIds || []);
        loadIntoCanvas(scratch.elements, scratch.files, true, scratch.appState);
        setSaveStatusSafe("local");
      }
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [canvasAPI, loadIntoCanvas, connectToLiveRoom, setSaveStatusSafe, showToast]);

  // Collaborator UserIdleState (ACTIVE / IDLE / AWAY) tracking when in a live room
  useEffect(() => {
    if (!isRoomActive) return;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        roomClientRef.current?.setUserState(UserIdleState.IDLE);
      }, 60_000);
    };
    const handleActivity = () => {
      if (!document.hidden) {
        roomClientRef.current?.setUserState(UserIdleState.ACTIVE);
        resetIdleTimer();
      }
    };
    const handleVisibility = () => {
      if (document.hidden) {
        if (idleTimer) clearTimeout(idleTimer);
        roomClientRef.current?.setUserState(UserIdleState.AWAY);
      } else {
        roomClientRef.current?.setUserState(UserIdleState.ACTIVE);
        resetIdleTimer();
      }
    };
    resetIdleTimer();
    window.addEventListener("pointermove", handleActivity, { passive: true });
    window.addEventListener("keydown", handleActivity);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      window.removeEventListener("pointermove", handleActivity);
      window.removeEventListener("keydown", handleActivity);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isRoomActive]);

  // Flush pending debounced local/cloud saves immediately on tab hide or window close
  useEffect(() => {
    const flushPendingSaves = () => {
      if (localSaveTimerRef.current) {
        clearTimeout(localSaveTimerRef.current);
        localSaveTimerRef.current = null;
      }
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingLocalSaveFnRef.current?.();
      pendingCloudSaveFnRef.current?.();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushPendingSaves();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", flushPendingSaves);
    window.addEventListener("beforeunload", flushPendingSaves);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", flushPendingSaves);
      window.removeEventListener("beforeunload", flushPendingSaves);
    };
  }, []);

  // Cleanup room socket, library debounce, and RAF on unmount
  useEffect(() => {
    return () => {
      roomClientRef.current?.disconnect();
      if (librarySaveTimerRef.current) {
        clearTimeout(librarySaveTimerRef.current);
      }
      if (viewportRafRef.current !== null) {
        cancelAnimationFrame(viewportRafRef.current);
      }
    };
  }, []);

  // Offline -> Online flush for dirty cached cloud scenes
  useEffect(() => {
    const handleOnline = async () => {
      if (!user) return;
      const dirty = await listDirtyLocalScenes();
      for (const rec of dirty) {
        const targetTeamId = rec.teamId || activeTeamId;
        if (!targetTeamId) continue;
        const targetFolderId = rec.folderId !== undefined ? rec.folderId : activeFolderId;
        try {
          const thumb = await generateThumbnailSvg(rec.elements, rec.appState, rec.files, isDark);
          let committedChunks = rec.chunkCount ?? 1;
          await saveCloudScene({
            sceneId: rec.id,
            teamId: targetTeamId,
            folderId: targetFolderId,
            ownerId: user.uid,
            title: rec.title,
            searchText: extractSearchText(rec.elements, rec.title),
            thumbnailSvg: thumb,
            elements: rec.elements,
            files: rec.files,
            slideOrder: rec.slideOrder,
            hiddenSlideIds: rec.hiddenSlideIds,
            viewBackgroundColor: rec.appState?.viewBackgroundColor,
            gridModeEnabled: rec.appState?.gridModeEnabled,
            previousChunkCount: rec.chunkCount,
            onCommitted: ({ chunkCount }) => {
              committedChunks = chunkCount;
              if (rec.id === activeSceneIdRef.current) {
                currentChunkCountRef.current = chunkCount;
              }
            },
            isNew: false,
          });
          await saveLocalScene({ ...rec, chunkCount: committedChunks, dirty: false });
          if (rec.id === activeSceneIdRef.current) {
            setSaveStatusSafe("saved");
          }
          showToast("Offline changes synced to cloud.");
        } catch {
          // Keep queued
        }
      }
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [user, activeTeamId, activeFolderId, isDark, setSaveStatusSafe, showToast]);

  // Persist to IndexedDB + debounced Firestore save (stable callback via refs)
  const schedulePersist = useCallback(
    (
      elements: readonly CanvasElement[],
      appState: CanvasAppState,
      files: CanvasBinaryFiles,
      overrideTitle?: string,
      overrideSlideOrder?: string[],
      overrideHiddenSlides?: string[]
    ) => {
      if (readOnlyModeRef.current) return;
      const effectiveTitle = overrideTitle ?? sceneTitleRef.current;
      const effectiveOrder = overrideSlideOrder ?? slideOrderRef.current;
      const effectiveHidden = overrideHiddenSlides ?? hiddenSlideIdsRef.current;
      const sceneId = activeSceneIdRef.current;
      const currentUser = userRef.current;
      const teamId = activeTeamIdRef.current;
      const teamRole = activeTeamRoleRef.current;
      const folderId = activeFolderIdRef.current;
      const dark = isDarkRef.current;

      const syncableElements = getSyncableElements(elements);

      // 1. Local-first IndexedDB save (300ms debounce)
      if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
      const runLocalSave = () => {
        pendingLocalSaveFnRef.current = null;
        saveLocalScene({
          id: sceneId,
          title: effectiveTitle,
          teamId: sceneId !== GUEST_SCRATCHPAD_ID ? teamId || undefined : undefined,
          folderId: sceneId !== GUEST_SCRATCHPAD_ID ? folderId : undefined,
          chunkCount: sceneId !== GUEST_SCRATCHPAD_ID ? currentChunkCountRef.current : undefined,
          elements: syncableElements,
          appState: {
            viewBackgroundColor: appState.viewBackgroundColor,
            gridModeEnabled: appState.gridModeEnabled,
          },
          files,
          slideOrder: effectiveOrder,
          hiddenSlideIds: effectiveHidden,
          updatedAt: Date.now(),
          dirty: sceneId !== GUEST_SCRATCHPAD_ID && !navigator.onLine,
        });
        if (
          sceneId === GUEST_SCRATCHPAD_ID &&
          currentUser &&
          getNonDeletedElements(syncableElements).length > 0
        ) {
          setHasScratchpadToMigrate((prev) => (prev ? prev : true));
        }
      };
      pendingLocalSaveFnRef.current = runLocalSave;
      localSaveTimerRef.current = setTimeout(runLocalSave, 300);

      // 2. Cloud Firestore save (1.5s debounce, skip no-op writes)
      if (!currentUser || !teamId || sceneId === GUEST_SCRATCHPAD_ID) {
        pendingCloudSaveFnRef.current = null;
        setSaveStatusSafe("local");
        return;
      }
      if (teamRole === "viewer") {
        pendingCloudSaveFnRef.current = null;
        setSaveStatusSafe("readonly");
        return;
      }

      const digest = buildCloudDigest(
        effectiveTitle,
        effectiveOrder,
        effectiveHidden,
        syncableElements,
        appState.viewBackgroundColor,
        appState.gridModeEnabled
      );
      if (digest === lastCloudDigestRef.current) {
        pendingCloudSaveFnRef.current = null;
        return;
      }

      if (!navigator.onLine) {
        pendingCloudSaveFnRef.current = null;
        setSaveStatusSafe("offline");
        return;
      }

      setSaveStatusSafe("saving");
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      const runCloudSave = async () => {
        pendingCloudSaveFnRef.current = null;
        try {
          const now = Date.now();
          let thumb = lastThumbSvgRef.current;
          if (!thumb || now - lastThumbAtRef.current >= 6000) {
            thumb = await generateThumbnailSvg(syncableElements, appState, files, dark);
            lastThumbSvgRef.current = thumb;
            lastThumbAtRef.current = now;
          }
          await saveCloudScene({
            sceneId,
            teamId,
            folderId,
            ownerId: currentUser.uid,
            title: effectiveTitle,
            searchText: extractSearchText(syncableElements, effectiveTitle),
            thumbnailSvg: thumb,
            elements: syncableElements,
            files,
            slideOrder: effectiveOrder,
            hiddenSlideIds: effectiveHidden,
            viewBackgroundColor: appState.viewBackgroundColor,
            gridModeEnabled: appState.gridModeEnabled,
            previousChunkCount: currentChunkCountRef.current,
            uploadedFileIds: uploadedFileIdsRef.current,
            onCommitted: ({ chunkCount, uploadedFileIds, removedFileIds }) => {
              currentChunkCountRef.current = chunkCount;
              uploadedFileIds.forEach((id) => uploadedFileIdsRef.current.add(id));
              removedFileIds.forEach((id) => uploadedFileIdsRef.current.delete(id));
            },
            isNew: false,
          });
          lastCloudDigestRef.current = digest;
          setSaveStatusSafe("saved");

          setScenes((prev) =>
            prev.map((s) =>
              s.id === sceneId
                ? {
                    ...s,
                    title: effectiveTitle,
                    thumbnailSvg: thumb || s.thumbnailSvg,
                    slideOrder: effectiveOrder,
                    hiddenSlideIds: effectiveHidden,
                    viewBackgroundColor: appState.viewBackgroundColor,
                    gridModeEnabled: appState.gridModeEnabled,
                    updatedAtMs: Date.now(),
                  }
                : s
            )
          );

          // Automatic 10-minute checkpoint snapshot
          if (Date.now() - lastAutosaveVersionRef.current > 600_000) {
            lastAutosaveVersionRef.current = Date.now();
            await saveSceneVersion(
              sceneId,
              currentUser,
              `Autosave · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
              syncableElements,
              true
            );
          }
        } catch {
          setSaveStatusSafe("offline");
          void saveLocalScene({
            id: sceneId,
            title: effectiveTitle,
            teamId,
            folderId,
            chunkCount: currentChunkCountRef.current,
            elements: syncableElements,
            appState: {
              viewBackgroundColor: appState.viewBackgroundColor,
              gridModeEnabled: appState.gridModeEnabled,
            },
            files,
            slideOrder: effectiveOrder,
            hiddenSlideIds: effectiveHidden,
            updatedAt: Date.now(),
            dirty: true,
          });
        }
      };
      pendingCloudSaveFnRef.current = () => {
        void runCloudSave();
      };
      saveTimerRef.current = setTimeout(runCloudSave, 1500);
    },
    [setSaveStatusSafe]
  );

  // Canvas change handler (referentially stable; avoids triggering re-renders while sketching)
  const handleCanvasChange = useCallback(
    (elements: readonly CanvasElement[], appState: CanvasAppState, files: CanvasBinaryFiles) => {
      if (isRemoteUpdateRef.current) return;

      const hasUnnormalized = elements.some(isUnnormalizedLinearElement);
      const safeElements = hasUnnormalized ? normalizeLinearElements(elements) : elements;

      const frameSig = getFrameSignature(safeElements);
      if (frameSig !== lastFrameSignatureRef.current) {
        lastFrameSignatureRef.current = frameSig;
        setElementsSnapshot(safeElements);
      }

      if (
        commentsCountRef.current > 0 &&
        isCloudSceneRef.current &&
        !presentingRef.current &&
        viewportRafRef.current === null
      ) {
        viewportRafRef.current = requestAnimationFrame(() => {
          viewportRafRef.current = null;
          setViewportTick((t) => t + 1);
        });
      }

      const isInteracting =
        Boolean(appState.newElement) ||
        Boolean(appState.resizingElement) ||
        Boolean(appState.multiElement) ||
        Boolean(appState.editingLinearElement) ||
        appState.selectedElementsAreBeingDragged ||
        appState.isResizing ||
        appState.isRotating ||
        appState.cursorButton === "down";

      if (hasUnnormalized && !isInteracting) {
        queueMicrotask(() => {
          const api = canvasAPIRef.current;
          if (!api || isRemoteUpdateRef.current) return;
          const latest = api.getSceneElementsIncludingDeleted();
          if (latest.some(isUnnormalizedLinearElement)) {
            isRemoteUpdateRef.current = true;
            try {
              api.updateScene({
                elements: normalizeLinearElements(latest),
                captureUpdate: CaptureUpdateAction.NEVER,
              });
            } finally {
              setTimeout(() => {
                isRemoteUpdateRef.current = false;
              }, 0);
            }
          }
        });
      }

      if (isRoomActiveRef.current && roomClientRef.current) {
        const syncable = getSyncableElements(safeElements);
        roomClientRef.current.broadcastElements(syncable);
        if (files && Object.keys(files).length > 0) {
          roomClientRef.current.broadcastFiles(files, syncable);
        }
      }
      schedulePersist(safeElements, appState, files);
    },
    [schedulePersist]
  );

  // Persist personal shape library updates to IndexedDB (debounced, loop-free)
  const handleLibraryChange = useCallback((libraryItems: CanvasLibraryItems) => {
    if (librarySaveTimerRef.current) {
      clearTimeout(librarySaveTimerRef.current);
    }
    librarySaveTimerRef.current = setTimeout(() => {
      savePersonalLibrary(libraryItems);
    }, 400);
  }, []);

  const handleScrollChange = useCallback(
    (scrollX: number, scrollY: number, zoom: CanvasAppState["zoom"]) => {
      if (
        commentsCountRef.current > 0 &&
        isCloudSceneRef.current &&
        !presentingRef.current &&
        viewportRafRef.current === null
      ) {
        viewportRafRef.current = requestAnimationFrame(() => {
          viewportRafRef.current = null;
          setViewportTick((t) => t + 1);
        });
      }
      if (isRoomActiveRef.current && roomClientRef.current) {
        roomClientRef.current.broadcastCursor({
          viewport: { scrollX, scrollY, zoom: zoom.value },
        });
      }
    },
    []
  );

  // Switch to a cloud scene
  const handleSelectScene = async (sceneId: string) => {
    setReadOnlyMode(false);
    setShareBannerTitle(null);
    setSelectedCommentId(null);
    try {
      const { meta, elements, files, uploadedFileIds } = await loadCloudSceneData(sceneId);
      uploadedFileIdsRef.current = uploadedFileIds;
      currentChunkCountRef.current = meta.chunkCount;
      lastThumbSvgRef.current = meta.thumbnailSvg;
      lastThumbAtRef.current = 0;

      setActiveSceneId(meta.id);
      setSceneTitle(meta.title);
      setActiveFolderId(meta.folderId);
      setSlideOrder(meta.slideOrder);
      setHiddenSlideIds(meta.hiddenSlideIds);

      loadIntoCanvas(elements, files, true, {
        viewBackgroundColor: meta.viewBackgroundColor,
        gridModeEnabled: meta.gridModeEnabled,
      });
      const currentEls = getSyncableElements(
        canvasAPI?.getSceneElementsIncludingDeleted() || elements
      );
      const currentAppState = canvasAPI?.getAppState();
      lastCloudDigestRef.current = buildCloudDigest(
        meta.title,
        meta.slideOrder,
        meta.hiddenSlideIds,
        currentEls,
        meta.viewBackgroundColor || currentAppState?.viewBackgroundColor,
        meta.gridModeEnabled ?? currentAppState?.gridModeEnabled
      );

      canvasAPI?.scrollToContent(elements, { fitToViewport: true });
      setSaveStatusSafe(activeTeamRole === "viewer" ? "readonly" : "saved");

      const [vers, cmts] = await Promise.all([
        listSceneVersions(meta.id),
        listSceneComments(meta.id),
      ]);
      setVersions(vers);
      setComments(cmts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load scene.");
    }
  };

  // Switch back to guest local scratchpad
  const handleSelectScratchpad = async () => {
    setReadOnlyMode(false);
    setShareBannerTitle(null);
    setSelectedCommentId(null);
    setVersions([]);
    setComments([]);
    setActiveFolderId(null);
    lastCloudDigestRef.current = "";
    uploadedFileIdsRef.current = new Set();
    currentChunkCountRef.current = 1;
    lastThumbSvgRef.current = "";
    lastThumbAtRef.current = 0;
    const scratch = await getLocalScene(GUEST_SCRATCHPAD_ID);
    setActiveSceneId(GUEST_SCRATCHPAD_ID);
    setSceneTitle(scratch?.title || "Untitled Sketch");
    setSlideOrder(scratch?.slideOrder || []);
    setHiddenSlideIds(scratch?.hiddenSlideIds || []);
    loadIntoCanvas(scratch?.elements || [], scratch?.files || {}, true, scratch?.appState);
    setSaveStatusSafe("local");
  };

  // Create new cloud scene
  const handleCreateCloudScene = async (folderId: string | null) => {
    if (!user || !activeTeamId) return;
    try {
      const title = `Untitled Scene ${scenes.length + 1}`;
      const newId = await saveCloudScene({
        teamId: activeTeamId,
        folderId,
        ownerId: user.uid,
        title,
        searchText: title,
        thumbnailSvg: "",
        elements: [],
        files: {},
        slideOrder: [],
        hiddenSlideIds: [],
        isNew: true,
      });
      const newMeta: SceneMeta = {
        id: newId,
        teamId: activeTeamId,
        folderId,
        ownerId: user.uid,
        title,
        searchText: title,
        thumbnailSvg: "",
        slideOrder: [],
        hiddenSlideIds: [],
        chunkCount: 1,
        schemaVersion: 1,
        updatedAtMs: Date.now(),
      };
      uploadedFileIdsRef.current = new Set();
      currentChunkCountRef.current = 1;
      lastThumbSvgRef.current = "";
      lastThumbAtRef.current = 0;

      setScenes((prev) => [newMeta, ...prev]);
      setActiveSceneId(newId);
      setSceneTitle(title);
      setActiveFolderId(folderId);
      setSlideOrder([]);
      setHiddenSlideIds([]);
      setVersions([]);
      setComments([]);
      loadIntoCanvas([], {}, true);
      const currentAppState = canvasAPI?.getAppState();
      lastCloudDigestRef.current = buildCloudDigest(
        title,
        [],
        [],
        [],
        currentAppState?.viewBackgroundColor,
        currentAppState?.gridModeEnabled
      );
      setSaveStatusSafe("saved");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not create cloud scene.");
    }
  };

  // Migrate guest scratchpad to cloud
  const handleMigrateScratchpad = async () => {
    if (!user || !activeTeamId || !canvasAPI) return;
    try {
      const scratch = await getLocalScene(GUEST_SCRATCHPAD_ID);
      if (!scratch) return;
      const thumb = await generateThumbnailSvg(
        scratch.elements,
        canvasAPI.getAppState(),
        scratch.files,
        isDark
      );
      const newId = await saveCloudScene({
        teamId: activeTeamId,
        folderId: null,
        ownerId: user.uid,
        title: scratch.title || "Imported Sketch",
        searchText: extractSearchText(scratch.elements, scratch.title || "Imported Sketch"),
        thumbnailSvg: thumb,
        elements: scratch.elements,
        files: scratch.files,
        slideOrder: scratch.slideOrder || [],
        hiddenSlideIds: scratch.hiddenSlideIds || [],
        isNew: true,
      });
      await saveLocalScene({ ...scratch, migratedToCloudId: newId });
      setHasScratchpadToMigrate(false);
      await refreshTeamData(activeTeamId, user.uid);
      await handleSelectScene(newId);
      showToast("Saved guest sketch to your cloud workspace.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save guest sketch to cloud.");
    }
  };

  // Pin comment handler on canvas pointer down (stable callback via refs)
  const handlePointerDown = useCallback(
    (
      _activeTool: CanvasAppState["activeTool"],
      pointerDownState: {
        origin: { x: number; y: number };
        hit: { element: CanvasElement | null };
      }
    ) => {
      if (!placingPinRef.current || !isCloudSceneRef.current || !userRef.current) return;
      const hitEl = pointerDownState.hit.element;
      const x = hitEl ? pointerDownState.origin.x - hitEl.x : pointerDownState.origin.x;
      const y = hitEl ? pointerDownState.origin.y - hitEl.y : pointerDownState.origin.y;
      setPendingPin({
        elementId: hitEl ? hitEl.id : null,
        x,
        y,
      });
      setPlacingPin(false);
    },
    []
  );

  const handlePointerUpdate = useCallback(
    (payload: {
      pointer: { x: number; y: number; tool: "pointer" | "laser" };
      button: "down" | "up";
      pointersMap: Map<number, Readonly<{ x: number; y: number }>>;
    }) => {
      if (isRoomActiveRef.current && roomClientRef.current) {
        const appState = canvasAPIRef.current?.getAppState();
        roomClientRef.current.broadcastCursor({
          pointer: payload.pointer,
          button: payload.button,
          selectedElementIds: appState?.selectedElementIds,
          viewport: appState
            ? {
                scrollX: appState.scrollX,
                scrollY: appState.scrollY,
                zoom: appState.zoom.value,
              }
            : undefined,
        });
      }
    },
    []
  );

  const handleOpenExport = useCallback(() => setActivePanel("export"), []);
  const handleOpenAi = useCallback(() => setActivePanel("ai"), []);
  const handleOpenAbout = useCallback(() => setActivePanel("about"), []);
  const validateEmbeddableUrl = useCallback((link: string) => {
    try {
      const parsed = new URL(link);
      const isHttp = parsed.protocol === "https:" || parsed.protocol === "http:";
      if (!isHttp || !parsed.hostname) return false;
      return parsed.hostname.includes(".") || parsed.hostname === "localhost";
    } catch {
      return false;
    }
  }, []);
  const studioCanvasChildren = useMemo(
    () => (
      <StudioCanvasChildren
        onOpenExport={handleOpenExport}
        onOpenAi={handleOpenAi}
        onOpenAbout={handleOpenAbout}
      />
    ),
    [handleOpenExport, handleOpenAi, handleOpenAbout]
  );

  const handleSubmitPendingPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPin || !pendingPinText.trim() || !user || !activeTeamId || !isCloudScene) return;
    try {
      const created = await addSceneComment({
        sceneId: activeSceneId,
        teamId: activeTeamId,
        user,
        elementId: pendingPin.elementId,
        x: pendingPin.x,
        y: pendingPin.y,
        text: pendingPinText.trim(),
      });
      setComments((prev) => [...prev, created]);
      setSelectedCommentId(created.id);
      setPendingPin(null);
      setPendingPinText("");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not post comment.");
    }
  };

  const handleToggleLaser = () => {
    if (!canvasAPI) return;
    if (laserActive) {
      canvasAPI.setActiveTool({ type: "hand" });
      setLaserActive(false);
    } else {
      canvasAPI.setActiveTool({ type: "laser" });
      setLaserActive(true);
    }
  };

  const handleStartPresentation = (startIdx = 0) => {
    const visible = slides.filter((s) => !s.hidden);
    if (visible.length === 0) {
      setActivePanel("slides");
      showToast("Add at least one Frame (F) to launch Slide Presentation mode.");
      return;
    }
    setActivePanel("none");
    setSidebarOpen(false);
    setSlideIndex(startIdx);
    setPresenting(true);
  };

  const handleExitPresentation = () => {
    setPresenting(false);
    setLaserActive(false);
    canvasAPI?.setActiveTool({ type: "selection" });
  };

  if (!authReady) {
    return (
      <div className="h-dvh w-screen flex items-center justify-center bg-white dark:bg-[#121212] text-sm text-[#6b7280]">
        Loading DiaDraw Studio...
      </div>
    );
  }

  return (
    <div
      className={`h-dvh w-screen flex flex-col overflow-hidden bg-white dark:bg-[#121212] ${
        presenting ? "diadraw-presenting" : ""
      }`}
    >
      {!presenting && (
        <TopStudioBar
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          teamName={activeTeamName}
          sceneTitle={sceneTitle}
          onRenameScene={(nextTitle) => {
            setSceneTitle(nextTitle);
            if (canvasAPI) {
              schedulePersist(
                canvasAPI.getSceneElements(),
                canvasAPI.getAppState(),
                canvasAPI.getFiles(),
                nextTitle
              );
            }
          }}
          canEdit={canEdit}
          saveStatus={saveStatus}
          activePanel={activePanel}
          onTogglePanel={setActivePanel}
          onStartPresentation={() => handleStartPresentation(0)}
          slideCount={slides.filter((s) => !s.hidden).length}
          isRoomActive={isRoomActive}
          roomPeerCount={roomPeers.length}
          themePreference={themePref}
          onCycleTheme={handleCycleTheme}
          unresolvedCommentCount={comments.filter((c) => !c.resolved).length}
        />
      )}

      {shareBannerTitle && !presenting && (
        <div className="px-4 py-2 border-b border-[#e5e7eb] dark:border-[#2e2e36] bg-[#6965db]/10 flex items-center justify-between text-xs">
          <span>
            Viewing encrypted read-only snapshot: <strong>{shareBannerTitle}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              const nextUrl = new URL(window.location.href);
              nextUrl.searchParams.delete("share");
              const nextHashParams = new URLSearchParams(nextUrl.hash.replace(/^#/, ""));
              nextHashParams.delete("key");
              const nextHash = nextHashParams.toString();
              nextUrl.hash = nextHash ? `#${nextHash}` : "";
              window.history.replaceState(
                {},
                "",
                `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
              );
              handleSelectScratchpad();
            }}
            className="font-semibold text-[#6965db] dark:text-[#8b87ff] hover:underline"
          >
            Return to Studio
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {!presenting && (
          <WorkspaceSidebar
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            user={user}
            onSignIn={() => signInWithGoogle().catch((e) => showToast(e.message))}
            onSignOut={() => signOutUser()}
            memberships={memberships}
            activeTeamId={activeTeamId}
            activeTeamRole={activeTeamRole}
            onSelectTeam={async (teamId) => {
              if (teamId === activeTeamId) return;
              if (isCloudScene) {
                await handleSelectScratchpad();
              }
              setActiveTeamId(teamId);
              if (user) {
                await refreshTeamData(teamId, user.uid);
              }
            }}
            onCreateTeam={async (name) => {
              if (!user) return;
              try {
                const entry = await createTeam(user, name);
                setMemberships((prev) => [...prev, entry]);
                setActiveTeamId(entry.teamId);
                await refreshTeamData(entry.teamId, user.uid);
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Could not create team.");
                throw err;
              }
            }}
            folders={folders}
            scenes={scenes}
            starredIds={starredIds}
            activeSceneId={activeSceneId}
            onSelectScene={async (sceneId) => {
              await handleSelectScene(sceneId);
              if (typeof window !== "undefined" && window.innerWidth < 768) {
                setSidebarOpen(false);
              }
            }}
            onSelectScratchpad={async () => {
              await handleSelectScratchpad();
              if (typeof window !== "undefined" && window.innerWidth < 768) {
                setSidebarOpen(false);
              }
            }}
            onCreateScene={async (folderId) => {
              await handleCreateCloudScene(folderId);
              if (typeof window !== "undefined" && window.innerWidth < 768) {
                setSidebarOpen(false);
              }
            }}
            onDeleteScene={async (sceneId) => {
              try {
                await deleteCloudScene(sceneId);
                setScenes((prev) => prev.filter((s) => s.id !== sceneId));
                if (activeSceneId === sceneId) {
                  await handleSelectScratchpad();
                }
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Could not delete scene.");
              }
            }}
            onToggleStar={async (sceneId) => {
              if (!user) return;
              try {
                const next = !starredIds.has(sceneId);
                await toggleSceneStar(user.uid, sceneId, next);
                setStarredIds((prev) => {
                  const copy = new Set(prev);
                  if (next) copy.add(sceneId);
                  else copy.delete(sceneId);
                  return copy;
                });
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Could not update star.");
              }
            }}
            onCreateFolder={async (name) => {
              if (!activeTeamId) return;
              try {
                const folder = await createFolder(activeTeamId, name);
                setFolders((prev) => [...prev, folder]);
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Could not create folder.");
                throw err;
              }
            }}
            onDeleteFolder={async (folderId) => {
              try {
                await deleteFolder(folderId, activeTeamId || undefined);
                setFolders((prev) => prev.filter((f) => f.id !== folderId));
                setScenes((prev) =>
                  prev.map((s) => (s.folderId === folderId ? { ...s, folderId: null } : s))
                );
                if (activeFolderId === folderId) {
                  setActiveFolderId(null);
                }
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Could not delete folder.");
              }
            }}
            onMoveSceneToFolder={async (sceneId, folderId) => {
              if (!user || !activeTeamId) return;
              try {
                await moveSceneToFolder(sceneId, folderId);
                setScenes((prev) =>
                  prev.map((s) => (s.id === sceneId ? { ...s, folderId } : s))
                );
                if (activeSceneId === sceneId) {
                  setActiveFolderId(folderId);
                }
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Could not move scene to folder.");
              }
            }}
            hasScratchpadToMigrate={hasScratchpadToMigrate}
            onMigrateScratchpad={handleMigrateScratchpad}
            loadingWorkspace={loadingWorkspace}
          />
        )}

        {/* Main Sketch Canvas Host */}
        <main className="flex-1 relative min-w-0 h-full diadraw-canvas-host">
          <SketchCanvas
            excalidrawAPI={handleCanvasAPI}
            theme={isDark ? THEME.DARK : THEME.LIGHT}
            viewModeEnabled={readOnlyMode || (presenting && !laserActive)}
            isCollaborating={isRoomActive}
            onChange={handleCanvasChange}
            onScrollChange={handleScrollChange}
            onPointerDown={handlePointerDown}
            onPointerUpdate={handlePointerUpdate}
            onLibraryChange={handleLibraryChange}
            validateEmbeddable={validateEmbeddableUrl}
            UIOptions={CANVAS_UI_OPTIONS}
          >
            {studioCanvasChildren}
          </SketchCanvas>

          {/* Element-Anchored Comment Pins */}
          <CommentsOverlay
            api={canvasAPI}
            comments={comments}
            visible={isCloudScene && !presenting}
            selectedCommentId={selectedCommentId}
            onSelectComment={(id) => {
              setSelectedCommentId(id);
              if (id) setActivePanel("comments");
            }}
            viewportTick={viewportTick}
          />

          {/* Inline Comment Pin Composer */}
          {pendingPin && (
            <form
              onSubmit={handleSubmitPendingPin}
              className="absolute top-3 sm:top-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-80 p-3 rounded-xl border border-[#e5e7eb] dark:border-[#2e2e36] bg-white dark:bg-[#1b1b1f] shadow-lg space-y-2"
            >
              <div className="text-xs font-semibold">
                {pendingPin.elementId ? "Pin comment to selected shape" : "Pin comment on canvas"}
              </div>
              <textarea
                value={pendingPinText}
                onChange={(e) => setPendingPinText(e.target.value)}
                rows={2}
                autoFocus
                maxLength={2000}
                placeholder="Write feedback..."
                className="w-full p-2 text-base sm:text-xs rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#f8f9fa] dark:bg-[#121212] outline-none focus:border-[#6965db]"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPendingPin(null);
                    setPendingPinText("");
                  }}
                  className="px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[44px] sm:min-h-0 text-xs rounded-md hover:bg-[#f1f3f5] dark:hover:bg-[#232329]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 sm:px-3 sm:py-1 min-h-[44px] sm:min-h-0 text-xs font-semibold rounded-md bg-[#6965db] text-white"
                >
                  Post Pin
                </button>
              </div>
            </form>
          )}
        </main>

        {/* Right Contextual Panels */}
        <LibrariesDrawer
          open={activePanel === "libraries" && !presenting}
          onClose={() => setActivePanel("none")}
          api={canvasAPI}
          user={user}
          activeTeamId={activeTeamId}
          canEdit={canEdit}
          teamLibraries={teamLibraries}
          onSaveTeamLibrary={async (name, itemsJson) => {
            if (!user || !activeTeamId) return;
            try {
              const created = await saveTeamLibrary(activeTeamId, user.uid, name, itemsJson);
              setTeamLibraries((prev) => [...prev, created]);
            } catch (err) {
              showToast(err instanceof Error ? err.message : "Could not save team library.");
              throw err;
            }
          }}
        />

        <SlidesDrawer
          open={activePanel === "slides" && !presenting}
          onClose={() => setActivePanel("none")}
          api={canvasAPI}
          slides={slides}
          onUpdateSlideOrder={(nextOrder) => {
            setSlideOrder(nextOrder);
            if (canvasAPI) {
              schedulePersist(
                canvasAPI.getSceneElements(),
                canvasAPI.getAppState(),
                canvasAPI.getFiles(),
                undefined,
                nextOrder,
                undefined
              );
            }
          }}
          onToggleSlideHidden={(frameId) => {
            const nextHidden = hiddenSlideIds.includes(frameId)
              ? hiddenSlideIds.filter((id) => id !== frameId)
              : [...hiddenSlideIds, frameId];
            setHiddenSlideIds(nextHidden);
            if (canvasAPI) {
              schedulePersist(
                canvasAPI.getSceneElements(),
                canvasAPI.getAppState(),
                canvasAPI.getFiles(),
                undefined,
                undefined,
                nextHidden
              );
            }
          }}
          onStartPresentation={handleStartPresentation}
          sceneTitle={sceneTitle}
          isDark={isDark}
          canEdit={canEdit}
          onError={showToast}
        />

        <HistoryDrawer
          open={activePanel === "history" && !presenting}
          onClose={() => setActivePanel("none")}
          versions={versions}
          canEdit={canEdit}
          isCloudScene={isCloudScene}
          onSaveNamedVersion={async (name) => {
            if (!user || !canvasAPI || !isCloudScene) return;
            try {
              const ver = await saveSceneVersion(
                activeSceneId,
                user,
                name,
                canvasAPI.getSceneElements(),
                false
              );
              setVersions((prev) => [ver, ...prev]);
              showToast(`Saved snapshot "${ver.name}"`);
            } catch (err) {
              showToast(err instanceof Error ? err.message : "Could not save snapshot.");
              throw err;
            }
          }}
          onRestoreVersion={async (ver) => {
            if (!canvasAPI) return;
            try {
              const parsed = JSON.parse(ver.elementsJson) as CanvasElement[];
              if (!Array.isArray(parsed)) {
                throw new Error("Snapshot payload is not valid.");
              }
              const files = canvasAPI.getFiles();
              const appState = canvasAPI.getAppState();
              lastCloudDigestRef.current = "";
              loadIntoCanvas(parsed, files, false);
              if (isRoomActiveRef.current && roomClientRef.current) {
                await roomClientRef.current.broadcastElements(getSyncableElements(parsed));
              }
              schedulePersist(parsed, appState, files);
              showToast(`Restored "${ver.name}"`);
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : "Could not restore snapshot (invalid data)."
              );
            }
          }}
        />

        <CommentsDrawer
          open={activePanel === "comments" && !presenting}
          onClose={() => {
            setActivePanel("none");
            setPlacingPin(false);
          }}
          isCloudScene={isCloudScene}
          comments={comments}
          selectedCommentId={selectedCommentId}
          onSelectComment={setSelectedCommentId}
          placingPin={placingPin}
          onTogglePlacingPin={() => setPlacingPin((v) => !v)}
          teamMembers={teamMembers}
          onLoadReplies={async (commentId) => {
            if (!isCloudScene) return;
            const reps = await listCommentReplies(activeSceneId, commentId);
            setComments((prev) =>
              prev.map((c) => (c.id === commentId ? { ...c, replies: reps } : c))
            );
          }}
          onAddReply={async (commentId, text) => {
            if (!user || !isCloudScene) return;
            try {
              const rep = await addCommentReply(activeSceneId, commentId, user, text);
              setComments((prev) =>
                prev.map((c) =>
                  c.id === commentId ? { ...c, replies: [...(c.replies || []), rep] } : c
                )
              );
            } catch (err) {
              showToast(err instanceof Error ? err.message : "Could not post reply.");
              throw err;
            }
          }}
          onResolveComment={async (commentId, resolved) => {
            if (!isCloudScene) return;
            try {
              await resolveSceneComment(activeSceneId, commentId, resolved);
              setComments((prev) =>
                prev.map((c) => (c.id === commentId ? { ...c, resolved } : c))
              );
            } catch (err) {
              showToast(err instanceof Error ? err.message : "Could not update comment.");
            }
          }}
          onJumpToComment={(c) => {
            if (!canvasAPI) return;
            const el = c.elementId
              ? canvasAPI
                  .getSceneElements()
                  .find((item) => item.id === c.elementId && !item.isDeleted)
              : null;
            if (el) {
              canvasAPI.scrollToContent([el], { fitToViewport: false, animate: true });
            } else {
              const appState = canvasAPI.getAppState();
              canvasAPI.updateScene({
                appState: {
                  scrollX: -c.x + appState.width / (2 * appState.zoom.value),
                  scrollY: -c.y + appState.height / (2 * appState.zoom.value),
                },
                captureUpdate: CaptureUpdateAction.NEVER,
              });
            }
          }}
        />
      </div>

      {/* Lazy-Loaded Modals & Presentation Overlay */}
      <Suspense fallback={null}>
        {activePanel === "ai" && (
          <AiStudioModal
            open
            onClose={() => setActivePanel("none")}
            api={canvasAPI}
            user={user}
            onSignIn={() => signInWithGoogle().catch((e) => showToast(e.message))}
            isDark={isDark}
          />
        )}

        {activePanel === "export" && (
          <ExportModal
            open
            onClose={() => setActivePanel("none")}
            api={canvasAPI}
            sceneTitle={sceneTitle}
            slideOrder={slideOrder}
            hiddenSlideIds={hiddenSlideIds}
            isDark={isDark}
            onImportScene={(elements, _appState, files) => {
              loadIntoCanvas(
                elements as readonly CanvasElement[],
                (files || {}) as CanvasBinaryFiles,
                false
              );
            }}
          />
        )}

        {activePanel === "share" && (
          <ShareAndTeamModal
            open
            onClose={() => setActivePanel("none")}
            user={user}
            onSignIn={() => signInWithGoogle().catch((e) => showToast(e.message))}
            isRoomActive={isRoomActive}
            roomLink={roomLink}
            roomStatus={roomStatus}
            roomPeers={roomPeers}
            followingPeerUid={followingPeerUid}
            onToggleFollowPeer={setFollowingPeerUid}
            onStartLiveRoom={async () => {
              const roomId = `rm_${crypto.randomUUID().slice(0, 12)}`;
              const keyStr = await generateEncryptionKeyString();
              await connectToLiveRoom(roomId, keyStr, true);
            }}
            onLeaveLiveRoom={() => {
              roomClientRef.current?.disconnect();
              roomClientRef.current = null;
              setIsRoomActive(false);
              setRoomLink(null);
              setRoomPeers([]);
              setFollowingPeerUid(null);
              canvasAPI?.updateScene({
                collaborators: new Map(),
                captureUpdate: CaptureUpdateAction.NEVER,
              });
              const nextUrl = new URL(window.location.href);
              nextUrl.searchParams.delete("room");
              const nextHashParams = new URLSearchParams(nextUrl.hash.replace(/^#/, ""));
              nextHashParams.delete("key");
              const nextHash = nextHashParams.toString();
              nextUrl.hash = nextHash ? `#${nextHash}` : "";
              window.history.replaceState(
                {},
                "",
                `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`
              );
            }}
            onCreateEncryptedShare={async () => {
              if (!user || !activeTeamId || !canvasAPI) {
                throw new Error("Sign in to generate an encrypted share link.");
              }
              const { shareId, keyString } = await createEncryptedShare({
                teamId: activeTeamId,
                sceneId:
                  activeSceneId === GUEST_SCRATCHPAD_ID
                    ? `snap_${crypto.randomUUID()}`
                    : activeSceneId,
                title: sceneTitle,
                userId: user.uid,
                elements: canvasAPI.getSceneElements(),
                files: canvasAPI.getFiles(),
              });
              return buildEncryptedLink("share", shareId, keyString);
            }}
            activeTeamId={activeTeamId}
            activeTeamName={activeTeamName}
            activeTeamRole={activeTeamRole}
            teamMembers={teamMembers}
            onChangeMemberRole={async (uid, role) => {
              if (!activeTeamId) return;
              try {
                await updateTeamMemberRole(activeTeamId, uid, role);
                setTeamMembers((prev) => prev.map((m) => (m.uid === uid ? { ...m, role } : m)));
              } catch (err) {
                showToast(err instanceof Error ? err.message : "Could not update member role.");
              }
            }}
            onCreateTeamInviteLink={async (role) => {
              if (!user || !activeTeamId) throw new Error("Missing active team.");
              const inviteId = await createTeamInvite(
                activeTeamId,
                activeTeamName,
                role,
                user.uid
              );
              const url = new URL(window.location.href);
              url.search = `?joinTeam=${encodeURIComponent(activeTeamId)}&invite=${encodeURIComponent(inviteId)}`;
              url.hash = "";
              return url.toString();
            }}
          />
        )}

        {activePanel === "about" && (
          <AboutModal open onClose={() => setActivePanel("none")} />
        )}
      </Suspense>

      <PresentationOverlay
        active={presenting}
        slides={slides}
        currentIndex={slideIndex}
        onChangeIndex={setSlideIndex}
        onExit={handleExitPresentation}
        api={canvasAPI}
        laserActive={laserActive}
        onToggleLaser={handleToggleLaser}
        sceneTitle={sceneTitle}
        isDark={isDark}
        onError={showToast}
      />

      <OfflineIndicator />

      {/* Non-blocking status toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-3 sm:right-4 max-w-[calc(100vw-1.5rem)] z-50 px-3.5 py-2 rounded-lg border border-[#e5e7eb] dark:border-[#2e2e36] bg-[#1b1b1f] dark:bg-[#f3f4f6] text-white dark:text-[#1b1b1f] text-xs font-medium shadow-lg"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
