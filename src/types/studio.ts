import type { ExcalidrawElement, ExcalidrawFrameLikeElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";

export type TeamRole = "owner" | "editor" | "viewer";

export type ThemePreference = "system" | "light" | "dark";

export type ActivePanel =
  | "none"
  | "ai"
  | "libraries"
  | "slides"
  | "history"
  | "comments"
  | "share"
  | "export"
  | "about";

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string | null;
  defaultTeamId: string;
  createdAt?: unknown;
}

export interface Team {
  id: string;
  name: string;
  ownerId: string;
  isPersonal?: boolean;
  createdAt?: unknown;
}

export interface TeamMember {
  uid: string;
  displayName: string;
  email?: string;
  role: TeamRole;
  joinedAt?: unknown;
}

export interface Folder {
  id: string;
  teamId: string;
  name: string;
  color: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SceneMeta {
  id: string;
  teamId: string;
  folderId: string | null;
  ownerId: string;
  title: string;
  searchText: string;
  thumbnailSvg: string;
  slideOrder: string[];
  hiddenSlideIds: string[];
  chunkCount: number;
  schemaVersion: number;
  viewBackgroundColor?: string;
  gridModeEnabled?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export interface ScenePayload {
  elements: readonly ExcalidrawElement[];
  appState: Partial<AppState>;
  files: BinaryFiles;
  slideOrder: string[];
  hiddenSlideIds: string[];
}

export interface SceneVersion {
  id: string;
  sceneId: string;
  name: string;
  authorId: string;
  authorName: string;
  elementsJson: string;
  isAutosave: boolean;
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface CommentReply {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface CanvasComment {
  id: string;
  sceneId: string;
  teamId: string;
  authorId: string;
  authorName: string;
  elementId: string | null;
  x: number;
  y: number;
  text: string;
  resolved: boolean;
  createdAt?: unknown;
  createdAtMs?: number;
  replies?: CommentReply[];
}

export interface ShareRecord {
  id: string;
  teamId: string;
  sceneId: string;
  title: string;
  createdBy: string;
  ciphertext: string;
  iv: string;
  revoked: boolean;
  createdAt?: unknown;
}

export interface TeamLibrary {
  id: string;
  teamId: string;
  name: string;
  itemsJson: string;
  createdBy: string;
  updatedAt?: unknown;
}

export interface LocalSceneRecord {
  id: string;
  title: string;
  teamId?: string;
  folderId?: string | null;
  chunkCount?: number;
  elements: readonly ExcalidrawElement[];
  appState: Partial<AppState>;
  files: BinaryFiles;
  slideOrder: string[];
  hiddenSlideIds: string[];
  updatedAt: number;
  dirty?: boolean;
  migratedToCloudId?: string | null;
}

export interface SlideItem {
  frame: ExcalidrawFrameLikeElement;
  title: string;
  hidden: boolean;
  index: number;
}

export interface RoomPeerPresence {
  uid: string;
  name: string;
  color: { background: string; stroke: string };
  pointer?: { x: number; y: number; tool: "pointer" | "laser" };
  button?: "up" | "down";
  selectedElementIds?: Record<string, true>;
  lastActiveAt: number;
}
