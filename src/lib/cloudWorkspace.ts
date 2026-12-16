import {
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { auth, db, googleProvider, handleFirestoreError, OperationType } from "./firebase";
import { chunkElements, collectReferencedFileIds, unchunkElements } from "./chunking";
import {
  encryptPayload,
  decryptPayload,
  generateEncryptionKeyString,
  importEncryptionKey,
} from "./crypto";
import type {
  CanvasComment,
  CommentReply,
  Folder,
  SceneMeta,
  SceneVersion,
  ShareRecord,
  Team,
  TeamLibrary,
  TeamMember,
  TeamRole,
  UserProfile,
} from "../types/studio";

export interface UserMembershipEntry {
  teamId: string;
  teamName: string;
  role: TeamRole;
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserAndPersonalTeam(user: User): Promise<{
  profile: UserProfile;
  memberships: UserMembershipEntry[];
}> {
  const userRef = doc(db, "users", user.uid);
  let profile: UserProfile | null = null;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      profile = snap.data() as UserProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  if (!profile) {
    const personalTeamId = `personal_${user.uid}`.slice(0, 128);
    const displayName = (user.displayName || user.email?.split("@")[0] || "Creator").slice(0, 120);
    const teamName = `${displayName.split(" ")[0]}'s Workspace`.slice(0, 100);

    const batch = writeBatch(db);
    batch.set(doc(db, "teams", personalTeamId), {
      name: teamName,
      ownerId: user.uid,
      isPersonal: true,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, "teams", personalTeamId, "members", user.uid), {
      uid: user.uid,
      displayName,
      role: "owner",
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, "users", user.uid, "memberships", personalTeamId), {
      teamId: personalTeamId,
      teamName,
      role: "owner",
      joinedAt: serverTimestamp(),
    });
    batch.set(userRef, {
      uid: user.uid,
      displayName,
      photoURL: user.photoURL || null,
      defaultTeamId: personalTeamId,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      profile = {
        uid: user.uid,
        displayName,
        photoURL: user.photoURL || null,
        defaultTeamId: personalTeamId,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  }

  const memberships = await listUserMemberships(user.uid);
  return { profile, memberships };
}

export async function listUserMemberships(uid: string): Promise<UserMembershipEntry[]> {
  const path = `users/${uid}/memberships`;
  try {
    const q = query(collection(db, "users", uid, "memberships"), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserMembershipEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createTeam(user: User, name: string): Promise<UserMembershipEntry> {
  const teamId = `team_${crypto.randomUUID()}`;
  const cleanName = name.trim().slice(0, 100) || "New Team";
  const displayName = (user.displayName || "Owner").slice(0, 120);

  const batch = writeBatch(db);
  batch.set(doc(db, "teams", teamId), {
    name: cleanName,
    ownerId: user.uid,
    isPersonal: false,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, "teams", teamId, "members", user.uid), {
    uid: user.uid,
    displayName,
    role: "owner",
    joinedAt: serverTimestamp(),
  });
  batch.set(doc(db, "users", user.uid, "memberships", teamId), {
    teamId,
    teamName: cleanName,
    role: "owner",
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { teamId, teamName: cleanName, role: "owner" };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `teams/${teamId}`);
  }
}

export async function listTeamMembers(teamId: string): Promise<TeamMember[]> {
  const path = `teams/${teamId}/members`;
  try {
    const q = query(collection(db, "teams", teamId, "members"), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TeamMember);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateTeamMemberRole(
  teamId: string,
  memberUid: string,
  role: TeamRole
): Promise<void> {
  const path = `teams/${teamId}/members/${memberUid}`;
  try {
    await updateDoc(doc(db, "teams", teamId, "members", memberUid), { role });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createTeamInvite(
  teamId: string,
  teamName: string,
  role: "editor" | "viewer",
  createdBy: string
): Promise<string> {
  const inviteId = `inv_${crypto.randomUUID()}`;
  try {
    await setDoc(doc(db, "teamInvites", inviteId), {
      teamId,
      teamName: teamName.slice(0, 100),
      role,
      createdBy,
      createdAt: serverTimestamp(),
    });
    return inviteId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `teamInvites/${inviteId}`);
  }
}

export async function acceptTeamInvite(user: User, inviteId: string): Promise<UserMembershipEntry> {
  const invitePath = `teamInvites/${inviteId}`;
  let inviteData: { teamId: string; teamName: string; role: "editor" | "viewer" } | null = null;
  try {
    const snap = await getDoc(doc(db, "teamInvites", inviteId));
    if (!snap.exists()) {
      throw new Error("Team invite link is invalid or expired.");
    }
    inviteData = snap.data() as { teamId: string; teamName: string; role: "editor" | "viewer" };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, invitePath);
  }

  const displayName = (user.displayName || user.email?.split("@")[0] || "Member").slice(0, 120);
  const batch = writeBatch(db);
  batch.set(doc(db, "teams", inviteData.teamId, "members", user.uid), {
    uid: user.uid,
    displayName,
    role: inviteData.role,
    inviteId,
    joinedAt: serverTimestamp(),
  });
  batch.set(doc(db, "users", user.uid, "memberships", inviteData.teamId), {
    teamId: inviteData.teamId,
    teamName: inviteData.teamName,
    role: inviteData.role,
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      teamId: inviteData.teamId,
      teamName: inviteData.teamName,
      role: inviteData.role,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `teams/${inviteData.teamId}/members/${user.uid}`);
  }
}

export async function listFolders(teamId: string): Promise<Folder[]> {
  try {
    const q = query(collection(db, "folders"), where("teamId", "==", teamId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Folder, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "folders");
  }
}

export async function createFolder(teamId: string, name: string, color = "#6965db"): Promise<Folder> {
  const id = `fld_${crypto.randomUUID()}`;
  const cleanName = name.trim().slice(0, 80) || "Untitled Folder";
  try {
    await setDoc(doc(db, "folders", id), {
      teamId,
      name: cleanName,
      color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, teamId, name: cleanName, color };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `folders/${id}`);
  }
}

export async function renameFolder(folderId: string, name: string): Promise<void> {
  try {
    await updateDoc(doc(db, "folders", folderId), {
      name: name.trim().slice(0, 80) || "Folder",
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `folders/${folderId}`);
  }
}

export async function deleteFolder(folderId: string, teamId?: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (teamId) {
      const q = query(
        collection(db, "scenes"),
        where("teamId", "==", teamId),
        where("folderId", "==", folderId),
        limit(100)
      );
      const snap = await getDocs(q);
      snap.docs.forEach((d) => {
        batch.update(d.ref, { folderId: null, updatedAt: serverTimestamp() });
      });
    }
    batch.delete(doc(db, "folders", folderId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `folders/${folderId}`);
  }
}

export async function moveSceneToFolder(sceneId: string, folderId: string | null): Promise<void> {
  try {
    await updateDoc(doc(db, "scenes", sceneId), {
      folderId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `scenes/${sceneId}`);
  }
}

export async function listScenes(teamId: string): Promise<SceneMeta[]> {
  try {
    const q = query(collection(db, "scenes"), where("teamId", "==", teamId), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const updatedAt = data.updatedAt as { toMillis?: () => number } | undefined;
        return {
          id: d.id,
          teamId: String(data.teamId),
          folderId: (data.folderId as string | null) ?? null,
          ownerId: String(data.ownerId),
          title: String(data.title || "Untitled"),
          searchText: String(data.searchText || ""),
          thumbnailSvg: String(data.thumbnailSvg || ""),
          slideOrder: Array.isArray(data.slideOrder) ? (data.slideOrder as string[]) : [],
          hiddenSlideIds: Array.isArray(data.hiddenSlideIds) ? (data.hiddenSlideIds as string[]) : [],
          chunkCount: Number(data.chunkCount || 1),
          schemaVersion: Number(data.schemaVersion || 1),
          viewBackgroundColor:
            typeof data.viewBackgroundColor === "string" ? data.viewBackgroundColor : undefined,
          gridModeEnabled:
            typeof data.gridModeEnabled === "boolean" ? data.gridModeEnabled : undefined,
          updatedAtMs: updatedAt?.toMillis ? updatedAt.toMillis() : Date.now(),
        } satisfies SceneMeta;
      })
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "scenes");
  }
}

export async function listStarredSceneIds(uid: string): Promise<Set<string>> {
  try {
    const q = query(collection(db, "users", uid, "stars"), limit(100));
    const snap = await getDocs(q);
    return new Set(snap.docs.map((d) => d.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/stars`);
  }
}

export async function toggleSceneStar(uid: string, sceneId: string, starred: boolean): Promise<void> {
  const ref = doc(db, "users", uid, "stars", sceneId);
  try {
    if (starred) {
      await setDoc(ref, { sceneId, createdAt: serverTimestamp() });
    } else {
      await deleteDoc(ref);
    }
  } catch (err) {
    handleFirestoreError(err, starred ? OperationType.CREATE : OperationType.DELETE, `users/${uid}/stars/${sceneId}`);
  }
}

export async function saveCloudScene(params: {
  sceneId?: string;
  teamId: string;
  folderId: string | null;
  ownerId: string;
  title: string;
  searchText: string;
  thumbnailSvg: string;
  elements: readonly ExcalidrawElement[];
  files: BinaryFiles;
  slideOrder: string[];
  hiddenSlideIds: string[];
  viewBackgroundColor?: string;
  gridModeEnabled?: boolean;
  previousChunkCount?: number;
  uploadedFileIds?: Set<string>;
  onCommitted?: (info: {
    chunkCount: number;
    uploadedFileIds: string[];
    removedFileIds: string[];
  }) => void;
  isNew: boolean;
}): Promise<string> {
  const id = params.sceneId || `scn_${crypto.randomUUID()}`;
  const chunks = chunkElements(params.elements);
  const cleanTitle = (params.title || "Untitled").trim().slice(0, 140);
  const cleanSearch = params.searchText.slice(0, 4000);
  const cleanThumb = params.thumbnailSvg.slice(0, 50000);
  const cleanSlideOrder = params.slideOrder.slice(0, 200);
  const cleanHidden = params.hiddenSlideIds.slice(0, 200);
  const cleanBg =
    typeof params.viewBackgroundColor === "string"
      ? params.viewBackgroundColor.slice(0, 32)
      : undefined;

  let batch = writeBatch(db);
  let opCount = 0;
  const batches = [batch];
  const pushOp = () => {
    opCount += 1;
    if (opCount >= 440) {
      batch = writeBatch(db);
      batches.push(batch);
      opCount = 0;
    }
  };

  const sceneRef = doc(db, "scenes", id);
  const baseFields: Record<string, unknown> = {
    folderId: params.folderId,
    title: cleanTitle,
    searchText: cleanSearch,
    thumbnailSvg: cleanThumb,
    slideOrder: cleanSlideOrder,
    hiddenSlideIds: cleanHidden,
    chunkCount: chunks.length,
    schemaVersion: 1,
    updatedAt: serverTimestamp(),
  };
  if (cleanBg) {
    baseFields.viewBackgroundColor = cleanBg;
  }
  if (typeof params.gridModeEnabled === "boolean") {
    baseFields.gridModeEnabled = params.gridModeEnabled;
  }

  if (params.isNew) {
    batch.set(sceneRef, {
      ...baseFields,
      teamId: params.teamId,
      ownerId: params.ownerId,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.update(sceneRef, baseFields);
  }
  pushOp();

  chunks.forEach((elementsJson, index) => {
    batch.set(doc(db, "scenes", id, "chunks", `chunk_${index}`), {
      index,
      elementsJson,
    });
    pushOp();
  });

  // Remove stale trailing chunks if the scene shrank
  const prevChunks = params.previousChunkCount ?? 0;
  for (let staleIdx = chunks.length; staleIdx < prevChunks; staleIdx++) {
    batch.delete(doc(db, "scenes", id, "chunks", `chunk_${staleIdx}`));
    pushOp();
  }

  // Only upload referenced embedded files not yet persisted; delete orphaned image files
  const referencedFileIds = collectReferencedFileIds(params.elements);
  const newlyUploaded: string[] = [];
  for (const [fileId, fileData] of Object.entries(params.files)) {
    if (!referencedFileIds.has(fileId)) continue;
    if (params.uploadedFileIds?.has(fileId)) continue;
    if (fileData?.dataURL && fileData.dataURL.length <= 790_000) {
      batch.set(doc(db, "scenes", id, "files", fileId), {
        fileId,
        mimeType: String(fileData.mimeType || "image/png").slice(0, 64),
        dataURL: fileData.dataURL,
        created: Number(fileData.created || Date.now()),
      });
      newlyUploaded.push(fileId);
      pushOp();
    }
  }

  const removedFileIds: string[] = [];
  if (params.uploadedFileIds) {
    for (const prevFileId of params.uploadedFileIds) {
      if (!referencedFileIds.has(prevFileId)) {
        batch.delete(doc(db, "scenes", id, "files", prevFileId));
        removedFileIds.push(prevFileId);
        pushOp();
      }
    }
  }

  try {
    for (const b of batches) {
      await b.commit();
    }
    params.onCommitted?.({
      chunkCount: chunks.length,
      uploadedFileIds: newlyUploaded,
      removedFileIds,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, params.isNew ? OperationType.CREATE : OperationType.UPDATE, `scenes/${id}`);
  }
}

export async function loadCloudSceneData(sceneId: string): Promise<{
  meta: SceneMeta;
  elements: ExcalidrawElement[];
  files: BinaryFiles;
  uploadedFileIds: Set<string>;
}> {
  let metaSnap;
  try {
    metaSnap = await getDoc(doc(db, "scenes", sceneId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `scenes/${sceneId}`);
  }

  if (!metaSnap.exists()) {
    throw new Error("Scene not found or you do not have access.");
  }

  const data = metaSnap.data() as Record<string, unknown>;
  const meta: SceneMeta = {
    id: metaSnap.id,
    teamId: String(data.teamId),
    folderId: (data.folderId as string | null) ?? null,
    ownerId: String(data.ownerId),
    title: String(data.title || "Untitled"),
    searchText: String(data.searchText || ""),
    thumbnailSvg: String(data.thumbnailSvg || ""),
    slideOrder: Array.isArray(data.slideOrder) ? (data.slideOrder as string[]) : [],
    hiddenSlideIds: Array.isArray(data.hiddenSlideIds) ? (data.hiddenSlideIds as string[]) : [],
    chunkCount: Number(data.chunkCount || 1),
    schemaVersion: Number(data.schemaVersion || 1),
    viewBackgroundColor:
      typeof data.viewBackgroundColor === "string" ? data.viewBackgroundColor : undefined,
    gridModeEnabled:
      typeof data.gridModeEnabled === "boolean" ? data.gridModeEnabled : undefined,
  };

  let chunkSnaps;
  try {
    chunkSnaps = await getDocs(query(collection(db, "scenes", sceneId, "chunks"), limit(50)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `scenes/${sceneId}/chunks`);
  }

  const orderedChunks = chunkSnaps.docs
    .map((d) => d.data() as { index: number; elementsJson: string })
    .filter((c) => typeof c.index === "number" && c.index >= 0 && c.index < meta.chunkCount)
    .sort((a, b) => a.index - b.index)
    .map((c) => c.elementsJson);

  const elements = unchunkElements<ExcalidrawElement>(orderedChunks);

  const files: BinaryFiles = {};
  const uploadedFileIds = new Set<string>();
  try {
    const fileSnaps = await getDocs(query(collection(db, "scenes", sceneId, "files"), limit(50)));
    for (const d of fileSnaps.docs) {
      const f = d.data() as { fileId: string; mimeType: string; dataURL: string; created: number };
      uploadedFileIds.add(f.fileId);
      files[f.fileId] = {
        id: f.fileId as BinaryFiles[string]["id"],
        mimeType: f.mimeType as BinaryFiles[string]["mimeType"],
        dataURL: f.dataURL as BinaryFiles[string]["dataURL"],
        created: f.created,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `scenes/${sceneId}/files`);
  }

  return { meta, elements, files, uploadedFileIds };
}

export async function deleteCloudScene(sceneId: string): Promise<void> {
  try {
    // Delete known subcollections first so no orphaned documents remain
    const subNames = ["chunks", "files", "versions"] as const;
    for (const sub of subNames) {
      const snap = await getDocs(query(collection(db, "scenes", sceneId, sub), limit(100)));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    const commentSnaps = await getDocs(query(collection(db, "scenes", sceneId, "comments"), limit(100)));
    if (!commentSnaps.empty) {
      for (const cDoc of commentSnaps.docs) {
        const replySnaps = await getDocs(
          query(collection(db, "scenes", sceneId, "comments", cDoc.id, "replies"), limit(50))
        );
        if (!replySnaps.empty) {
          const repBatch = writeBatch(db);
          replySnaps.docs.forEach((r) => repBatch.delete(r.ref));
          await repBatch.commit();
        }
      }
      const cBatch = writeBatch(db);
      commentSnaps.docs.forEach((d) => cBatch.delete(d.ref));
      await cBatch.commit();
    }

    await deleteDoc(doc(db, "scenes", sceneId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `scenes/${sceneId}`);
  }
}

export async function saveSceneVersion(
  sceneId: string,
  user: User,
  name: string,
  elements: readonly ExcalidrawElement[],
  isAutosave: boolean
): Promise<SceneVersion> {
  const versionId = `ver_${crypto.randomUUID()}`;
  let elementsJson = JSON.stringify(elements);
  if (elementsJson.length > 800_000) {
    elementsJson = JSON.stringify(elements.filter((el) => !el.isDeleted));
  }
  if (elementsJson.length > 800_000) {
    throw new Error("Scene snapshot exceeds the 800 KB version history limit.");
  }
  const authorName = (user.displayName || "Editor").slice(0, 120);
  const cleanName = name.trim().slice(0, 120) || "Snapshot";

  try {
    await setDoc(doc(db, "scenes", sceneId, "versions", versionId), {
      name: cleanName,
      authorId: user.uid,
      authorName,
      elementsJson,
      isAutosave,
      createdAt: serverTimestamp(),
    });
    return {
      id: versionId,
      sceneId,
      name: cleanName,
      authorId: user.uid,
      authorName,
      elementsJson,
      isAutosave,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `scenes/${sceneId}/versions/${versionId}`);
  }
}

export async function listSceneVersions(sceneId: string): Promise<SceneVersion[]> {
  try {
    const q = query(
      collection(db, "scenes", sceneId, "versions"),
      orderBy("createdAt", "desc"),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const ts = data.createdAt as { toMillis?: () => number } | undefined;
      return {
        id: d.id,
        sceneId,
        name: String(data.name || "Snapshot"),
        authorId: String(data.authorId),
        authorName: String(data.authorName || "Editor"),
        elementsJson: String(data.elementsJson || "[]"),
        isAutosave: Boolean(data.isAutosave),
        createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `scenes/${sceneId}/versions`);
  }
}

export async function listSceneComments(sceneId: string): Promise<CanvasComment[]> {
  try {
    const q = query(collection(db, "scenes", sceneId, "comments"), limit(100));
    const snap = await getDocs(q);
    const comments: CanvasComment[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const ts = data.createdAt as { toMillis?: () => number } | undefined;
      return {
        id: d.id,
        sceneId,
        teamId: String(data.teamId),
        authorId: String(data.authorId),
        authorName: String(data.authorName || "Member"),
        elementId: (data.elementId as string | null) ?? null,
        x: Number(data.x || 0),
        y: Number(data.y || 0),
        text: String(data.text || ""),
        resolved: Boolean(data.resolved),
        createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
      };
    });
    return comments.sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `scenes/${sceneId}/comments`);
  }
}

export async function listCommentReplies(
  sceneId: string,
  commentId: string
): Promise<CommentReply[]> {
  try {
    const repSnap = await getDocs(
      query(collection(db, "scenes", sceneId, "comments", commentId, "replies"), limit(30))
    );
    return repSnap.docs
      .map((r) => {
        const rd = r.data() as Record<string, unknown>;
        const rts = rd.createdAt as { toMillis?: () => number } | undefined;
        return {
          id: r.id,
          authorId: String(rd.authorId),
          authorName: String(rd.authorName || "Member"),
          text: String(rd.text || ""),
          createdAtMs: rts?.toMillis ? rts.toMillis() : Date.now(),
        };
      })
      .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.LIST,
      `scenes/${sceneId}/comments/${commentId}/replies`
    );
  }
}

export async function addSceneComment(params: {
  sceneId: string;
  teamId: string;
  user: User;
  elementId: string | null;
  x: number;
  y: number;
  text: string;
}): Promise<CanvasComment> {
  const commentId = `cmt_${crypto.randomUUID()}`;
  const authorName = (params.user.displayName || "Member").slice(0, 120);
  const cleanText = params.text.trim().slice(0, 2000);
  try {
    await setDoc(doc(db, "scenes", params.sceneId, "comments", commentId), {
      teamId: params.teamId,
      authorId: params.user.uid,
      authorName,
      elementId: params.elementId,
      x: params.x,
      y: params.y,
      text: cleanText,
      resolved: false,
      createdAt: serverTimestamp(),
    });
    return {
      id: commentId,
      sceneId: params.sceneId,
      teamId: params.teamId,
      authorId: params.user.uid,
      authorName,
      elementId: params.elementId,
      x: params.x,
      y: params.y,
      text: cleanText,
      resolved: false,
      createdAtMs: Date.now(),
      replies: [],
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `scenes/${params.sceneId}/comments/${commentId}`);
  }
}

export async function addCommentReply(
  sceneId: string,
  commentId: string,
  user: User,
  text: string
): Promise<CommentReply> {
  const replyId = `rep_${crypto.randomUUID()}`;
  const authorName = (user.displayName || "Member").slice(0, 120);
  const cleanText = text.trim().slice(0, 2000);
  try {
    await setDoc(doc(db, "scenes", sceneId, "comments", commentId, "replies", replyId), {
      authorId: user.uid,
      authorName,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    return {
      id: replyId,
      authorId: user.uid,
      authorName,
      text: cleanText,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `scenes/${sceneId}/comments/${commentId}/replies/${replyId}`
    );
  }
}

export async function resolveSceneComment(
  sceneId: string,
  commentId: string,
  resolved: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, "scenes", sceneId, "comments", commentId), { resolved });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `scenes/${sceneId}/comments/${commentId}`);
  }
}

export async function createEncryptedShare(params: {
  teamId: string;
  sceneId: string;
  title: string;
  userId: string;
  elements: readonly ExcalidrawElement[];
  files: BinaryFiles;
}): Promise<{ shareId: string; keyString: string }> {
  const shareId = `shr_${crypto.randomUUID()}`;
  const keyString = await generateEncryptionKeyString();
  const key = await importEncryptionKey(keyString);

  const payload = {
    title: params.title,
    elements: params.elements,
    files: params.files,
  };
  const { iv, ciphertext } = await encryptPayload(payload, key);

  if (ciphertext.length > 890_000) {
    throw new Error("Scene snapshot exceeds encrypted share limit. Try removing large embedded images first.");
  }

  try {
    await setDoc(doc(db, "shares", shareId), {
      teamId: params.teamId,
      sceneId: params.sceneId,
      title: (params.title || "Shared Scene").slice(0, 140),
      createdBy: params.userId,
      ciphertext,
      iv,
      revoked: false,
      createdAt: serverTimestamp(),
    });
    return { shareId, keyString };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shares/${shareId}`);
  }
}

export async function loadEncryptedShare(
  shareId: string,
  keyString: string
): Promise<{ title: string; elements: ExcalidrawElement[]; files: BinaryFiles }> {
  let snap;
  try {
    snap = await getDoc(doc(db, "shares", shareId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shares/${shareId}`);
  }

  if (!snap.exists()) {
    throw new Error("Share link not found or has been revoked.");
  }

  const record = snap.data() as ShareRecord;
  if (record.revoked) {
    throw new Error("This share link has been revoked by its owner.");
  }

  const key = await importEncryptionKey(keyString);
  return decryptPayload<{ title: string; elements: ExcalidrawElement[]; files: BinaryFiles }>(
    record.iv,
    record.ciphertext,
    key
  );
}

export async function listTeamLibraries(teamId: string): Promise<TeamLibrary[]> {
  try {
    const q = query(collection(db, "libraries"), where("teamId", "==", teamId), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamLibrary, "id">) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "libraries");
  }
}

export async function saveTeamLibrary(
  teamId: string,
  userId: string,
  name: string,
  itemsJson: string
): Promise<TeamLibrary> {
  if (itemsJson.length < 2 || itemsJson.length > 800_000) {
    throw new Error("Team library exceeds the 800 KB limit. Try saving fewer shapes.");
  }
  const id = `lib_${crypto.randomUUID()}`;
  const cleanName = name.trim().slice(0, 100) || "Team Library";
  try {
    await setDoc(doc(db, "libraries", id), {
      teamId,
      name: cleanName,
      itemsJson,
      createdBy: userId,
      updatedAt: serverTimestamp(),
    });
    return { id, teamId, name: cleanName, itemsJson, createdBy: userId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `libraries/${id}`);
  }
}
