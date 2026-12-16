import { UserIdleState } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type {
  BinaryFileData,
  BinaryFiles,
  Collaborator,
  SocketId,
} from "@excalidraw/excalidraw/types";
import { decryptPayload, encryptPayload, importEncryptionKey } from "./crypto";
import { collectReferencedFileIds, type VersionedElement } from "./chunking";

export interface EncryptedElementPacket {
  id: string;
  version: number;
  versionNonce: number;
  iv: string;
  ciphertext: string;
}

export interface EncryptedFilePacket {
  fileId: string;
  iv: string;
  ciphertext: string;
}

export interface RoomPeerInfo {
  uid: string;
  name: string;
  color: { background: string; stroke: string };
}

export interface PeerViewport {
  scrollX: number;
  scrollY: number;
  zoom: number;
}

interface CursorPayload {
  name: string;
  color: { background: string; stroke: string };
  userState?: UserIdleState;
  pointer?: { x: number; y: number; tool: "pointer" | "laser" };
  button?: "up" | "down";
  selectedElementIds?: Record<string, true>;
  viewport?: PeerViewport;
}

const PEER_COLORS = [
  { background: "#e7e6fb", stroke: "#6965db" },
  { background: "#d0ebff", stroke: "#1971c2" },
  { background: "#d3f9d8", stroke: "#2f9e44" },
  { background: "#ffe8cc", stroke: "#e8590c" },
  { background: "#f3d9fa", stroke: "#9c36b5" },
  { background: "#fff3bf", stroke: "#e67700" },
];

export function pickPeerColor(uid: string): { background: string; stroke: string } {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) | 0;
  }
  return PEER_COLORS[Math.abs(hash) % PEER_COLORS.length];
}

export class EncryptedRoomClient {
  private ws: WebSocket | null = null;
  private cryptoKey: CryptoKey | null = null;
  private sentVersions = new Map<string, { version: number; versionNonce: number }>();
  private sentFileIds = new Set<string>();
  private collaborators = new Map<SocketId, Collaborator>();
  private peerViewports = new Map<string, PeerViewport>();
  private currentUserState: UserIdleState = UserIdleState.ACTIVE;
  private lastCursorSentAt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedManually = false;
  private hasConnectedOnce = false;
  private getReconnectState?: () => {
    elements: readonly ExcalidrawElement[];
    files: BinaryFiles;
  };

  constructor(
    private roomId: string,
    private keyString: string,
    private uid: string,
    private name: string,
    private color: { background: string; stroke: string },
    private callbacks: {
      onRemoteElements: (elements: ExcalidrawElement[]) => void;
      onRemoteFiles?: (files: BinaryFileData[]) => void;
      onCollaboratorsChange: (
        collaborators: Map<SocketId, Collaborator>,
        peerViewports: Map<string, PeerViewport>
      ) => void;
      onPeersChange: (peers: RoomPeerInfo[]) => void;
      onStatusChange: (status: "connecting" | "connected" | "disconnected") => void;
      onError?: (message: string) => void;
    }
  ) {}

  async connect(
    initialElements: readonly ExcalidrawElement[],
    initialFiles: BinaryFiles = {},
    broadcastInitialOnOpen = false,
    getReconnectState?: () => {
      elements: readonly ExcalidrawElement[];
      files: BinaryFiles;
    }
  ): Promise<void> {
    this.closedManually = false;
    this.hasConnectedOnce = false;
    this.getReconnectState = getReconnectState;
    this.cryptoKey = await importEncryptionKey(this.keyString);
    this.openSocket(
      broadcastInitialOnOpen ? initialElements : [],
      broadcastInitialOnOpen ? initialFiles : {},
      false
    );
  }

  private openSocket(
    initialElements: readonly ExcalidrawElement[],
    initialFiles: BinaryFiles,
    isReconnect: boolean
  ): void {
    this.callbacks.onStatusChange("connecting");
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/room`);
    this.ws = ws;

    ws.onopen = async () => {
      this.hasConnectedOnce = true;
      this.callbacks.onStatusChange("connected");
      ws.send(
        JSON.stringify({
          type: "join",
          roomId: this.roomId,
          uid: this.uid,
          name: this.name,
          color: this.color,
        })
      );
      if (Object.keys(initialFiles).length > 0) {
        await this.broadcastFiles(initialFiles, initialElements);
      }
      if (initialElements.length > 0) {
        await this.broadcastElements(initialElements);
      }
    };

    ws.onmessage = async (event) => {
      if (!this.cryptoKey) return;
      try {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          elements?: EncryptedElementPacket[];
          files?: EncryptedFilePacket[];
          peers?: RoomPeerInfo[];
          uid?: string;
          iv?: string;
          ciphertext?: string;
          error?: string;
        };

        if (msg.type === "room:error") {
          this.closedManually = true;
          this.callbacks.onStatusChange("disconnected");
          this.callbacks.onError?.(msg.error || "Live room connection rejected.");
          ws.close();
          return;
        }

        if (msg.type === "room:init") {
          if (msg.peers) {
            this.callbacks.onPeersChange(msg.peers);
          }
          if (msg.files && msg.files.length > 0) {
            await this.decryptAndDeliverFiles(msg.files);
          }
          if (msg.elements && msg.elements.length > 0) {
            await this.decryptAndDeliverElements(msg.elements);
          } else if (isReconnect && this.getReconnectState) {
            // Room is empty after reconnect (e.g. server restart): re-seed room from local state
            const snapshot = this.getReconnectState();
            if (snapshot.elements.length > 0) {
              this.sentVersions.clear();
              this.sentFileIds.clear();
              await this.broadcastFiles(snapshot.files, snapshot.elements);
              await this.broadcastElements(snapshot.elements);
            }
          }
        } else if (msg.type === "elements:delta" && msg.elements) {
          await this.decryptAndDeliverElements(msg.elements);
        } else if (msg.type === "files:delta" && msg.files) {
          await this.decryptAndDeliverFiles(msg.files);
        } else if (msg.type === "presence:peers" && msg.peers) {
          this.callbacks.onPeersChange(msg.peers);
          const activeSet = new Set(msg.peers.map((p) => p.uid));
          for (const key of this.collaborators.keys()) {
            if (!activeSet.has(key)) {
              this.collaborators.delete(key);
              this.peerViewports.delete(key);
            }
          }
          this.callbacks.onCollaboratorsChange(
            new Map(this.collaborators),
            new Map(this.peerViewports)
          );
        } else if (msg.type === "presence:cursor" && msg.uid && msg.iv && msg.ciphertext) {
          const payload = await decryptPayload<CursorPayload>(
            msg.iv,
            msg.ciphertext,
            this.cryptoKey
          );
          const sid = msg.uid as SocketId;
          this.collaborators.set(sid, {
            id: msg.uid,
            socketId: sid,
            username: payload.name,
            color: payload.color,
            userState: payload.userState || UserIdleState.ACTIVE,
            pointer: payload.pointer,
            button: payload.button,
            selectedElementIds: payload.selectedElementIds,
          });
          if (payload.viewport) {
            this.peerViewports.set(msg.uid, payload.viewport);
          }
          this.callbacks.onCollaboratorsChange(
            new Map(this.collaborators),
            new Map(this.peerViewports)
          );
        }
      } catch {
        // Ignore packets encrypted with a mismatched key
      }
    };

    ws.onclose = () => {
      this.callbacks.onStatusChange("disconnected");
      if (!this.closedManually) {
        this.reconnectTimer = setTimeout(() => {
          const snapshot = this.getReconnectState?.();
          this.openSocket(
            snapshot?.elements || [],
            snapshot?.files || {},
            this.hasConnectedOnce
          );
        }, 2500);
      }
    };
  }

  private async decryptAndDeliverFiles(packets: EncryptedFilePacket[]): Promise<void> {
    if (!this.cryptoKey) return;
    const decrypted: BinaryFileData[] = [];
    for (const pkt of packets) {
      try {
        const fileData = await decryptPayload<BinaryFileData>(
          pkt.iv,
          pkt.ciphertext,
          this.cryptoKey
        );
        this.sentFileIds.add(pkt.fileId);
        decrypted.push(fileData);
      } catch {
        // Skip undecryptable file
      }
    }
    if (decrypted.length > 0) {
      this.callbacks.onRemoteFiles?.(decrypted);
    }
  }

  private async decryptAndDeliverElements(packets: EncryptedElementPacket[]): Promise<void> {
    if (!this.cryptoKey) return;
    const decrypted: ExcalidrawElement[] = [];
    for (const pkt of packets) {
      try {
        const el = await decryptPayload<ExcalidrawElement>(pkt.iv, pkt.ciphertext, this.cryptoKey);
        this.sentVersions.set(el.id, {
          version: el.version,
          versionNonce: el.versionNonce,
        });
        decrypted.push(el);
      } catch {
        // Skip undecryptable element
      }
    }
    if (decrypted.length > 0) {
      this.callbacks.onRemoteElements(decrypted);
    }
  }

  async broadcastFiles(
    files: BinaryFiles,
    elements?: readonly ExcalidrawElement[]
  ): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.cryptoKey) return;
    const referencedIds = elements ? collectReferencedFileIds(elements) : null;
    const packets: EncryptedFilePacket[] = [];
    for (const [fileId, fileData] of Object.entries(files)) {
      if (referencedIds && !referencedIds.has(fileId)) continue;
      if (this.sentFileIds.has(fileId)) continue;
      if (!fileData?.dataURL || fileData.dataURL.length > 850_000) continue;
      const { iv, ciphertext } = await encryptPayload(fileData, this.cryptoKey);
      this.sentFileIds.add(fileId);
      packets.push({ fileId, iv, ciphertext });
    }
    if (packets.length === 0) return;

    this.ws.send(
      JSON.stringify({
        type: "files:delta",
        roomId: this.roomId,
        files: packets,
      })
    );
  }

  async broadcastElements(elements: readonly ExcalidrawElement[]): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.cryptoKey) return;

    const changed: ExcalidrawElement[] = [];
    for (const el of elements) {
      const prev = this.sentVersions.get(el.id);
      if (
        !prev ||
        el.version > prev.version ||
        (el.version === prev.version && el.versionNonce !== prev.versionNonce)
      ) {
        changed.push(el);
      }
    }

    if (changed.length === 0) return;

    const packets: EncryptedElementPacket[] = [];
    for (const el of changed) {
      const { iv, ciphertext } = await encryptPayload(el, this.cryptoKey);
      this.sentVersions.set(el.id, {
        version: (el as unknown as VersionedElement).version,
        versionNonce: (el as unknown as VersionedElement).versionNonce,
      });
      packets.push({
        id: el.id,
        version: el.version,
        versionNonce: el.versionNonce,
        iv,
        ciphertext,
      });
    }

    this.ws.send(
      JSON.stringify({
        type: "elements:delta",
        roomId: this.roomId,
        elements: packets,
      })
    );
  }

  async setUserState(userState: UserIdleState): Promise<void> {
    if (this.currentUserState === userState) return;
    this.currentUserState = userState;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.cryptoKey) return;
    const payload: CursorPayload = {
      name: this.name,
      color: this.color,
      userState,
    };
    const { iv, ciphertext } = await encryptPayload(payload, this.cryptoKey);
    this.ws.send(
      JSON.stringify({
        type: "presence:cursor",
        roomId: this.roomId,
        iv,
        ciphertext,
      })
    );
  }

  async broadcastCursor(cursor: {
    pointer?: { x: number; y: number; tool: "pointer" | "laser" };
    button?: "up" | "down";
    selectedElementIds?: Record<string, true>;
    viewport?: PeerViewport;
  }): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.cryptoKey) return;
    if (
      this.currentUserState === UserIdleState.AWAY ||
      (typeof document !== "undefined" && document.hidden)
    ) {
      return;
    }
    const now = Date.now();
    if (now - this.lastCursorSentAt < 65) return;
    this.lastCursorSentAt = now;

    const payload: CursorPayload = {
      name: this.name,
      color: this.color,
      userState: this.currentUserState,
      pointer: cursor.pointer,
      button: cursor.button,
      selectedElementIds: cursor.selectedElementIds,
      viewport: cursor.viewport,
    };
    const { iv, ciphertext } = await encryptPayload(payload, this.cryptoKey);
    this.ws.send(
      JSON.stringify({
        type: "presence:cursor",
        roomId: this.roomId,
        iv,
        ciphertext,
      })
    );
  }

  disconnect(): void {
    this.closedManually = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
