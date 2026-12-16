# Security Specification — DiaDraw Studio

## 1. Data Invariants
1. A user document `/users/{userId}` can only be read or written by the authenticated user whose `request.auth.uid == userId`.
2. Team resources (`folders`, `scenes`, `libraries`) require `teamId` membership verified via `/teams/{teamId}/members/{request.auth.uid}`.
3. Scene subcollections (`chunks`, `files`, `versions`, `comments`, `replies`) derive their `teamId` by looking up the parent `/scenes/{sceneId}` document via `get()`.
4. `viewer` role can read scenes/subcollections and create comments/replies, but CANNOT create/update/delete scenes, chunks, files, versions, folders, or team libraries.
5. `editor` and `owner` roles can create/update/delete scenes, folders, versions, and libraries within their team; only `owner` can rename/delete the team, manage member roles, or create/delete team invites.
6. All `ownerId`, `teamId`, `authorId`, and `createdAt` fields are immutable after creation, and `createdAt`/`updatedAt` must equal `request.time`.
7. Public read-only shares (`/shares/{shareId}`) allow `get` only when `revoked == false` and hold strictly AES-GCM encrypted ciphertext.

## 2. The Dirty Dozen Adversarial Payloads
1. **Shadow Field Injection on Scene**: `{ title: "Hack", isAdmin: true, ... }` -> Rejected (`hasOnly` key allowlist).
2. **Identity Spoofing on Scene Create**: `{ ownerId: "other-uid", ... }` -> Rejected (`ownerId == request.auth.uid`).
3. **Oversized Document ID**: `docId = "a".repeat(200)` -> Rejected (`isValidId` <= 128 chars).
4. **Invalid Characters in ID**: `docId = "../etc/passwd"` -> Rejected (`^[a-zA-Z0-9_-]+$`).
5. **Client-Spoofed Timestamp**: `{ createdAt: new Date(0) }` -> Rejected (`createdAt == request.time`).
6. **Viewer Escalation**: Viewer attempts to write `/scenes/{sceneId}/chunks/0` -> Rejected (`isTeamEditorOrOwner`).
7. **Self-Role Escalation**: Editor updates `/teams/{teamId}/members/{uid}` to `{ role: "owner" }` -> Rejected (`isTeamOwner`).
8. **Cross-Team Mutation**: User attempts to change `teamId` on an existing scene -> Rejected (`incoming().teamId == existing().teamId`).
9. **Oversized Chunk Payload**: `elementsJson` > 800,000 chars -> Rejected (size limit).
10. **Unverified Email Write**: Token with `email_verified: false` attempts scene creation -> Rejected (`isVerifiedUser()`).
11. **List Without Team Filter**: Unscoped `list` query on `/scenes` -> Rejected (`allow list` requires `isTeamMember(resource.data.teamId)`).
12. **Reading Revoked Share**: Unauthenticated `get` on `/shares/{shareId}` where `revoked == true` -> Rejected (`resource.data.revoked == false`).

## 3. Runtime, AI & Live Collaboration Security Controls
1. **Server-Side AI Auth & Secret Isolation**: `/api/ai/text-to-diagram` and `/api/ai/wireframe-to-code` verify Firebase ID tokens via `firebase-admin/auth` (`verifyIdToken`), keep `GEMINI_API_KEY` strictly server-side, disable Gemini interaction storage (`store: false`), enforce per-UID hourly sliding-window rate limits (`20/hr` diagram, `10/hr` code), and abort upstream calls at `55s`.
2. **Untrusted Wireframe Preview Sandboxing**: AI-generated `previewHtml` renders inside `<iframe sandbox="" srcDoc={...} />` with `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />`, blocking scripts, network requests, forms, and parent-origin access.
3. **Zero-Knowledge Live Rooms & Shares**: AES-GCM 256-bit keys live solely in URL `#key=` hash fragments and never reach Express, WebSocket logs, or Firestore.
4. **WebSocket Peer & Room Isolation (`/ws/room`)**: Connections are keyed by server-generated `connectionId` (`randomUUID()`) so untrusted `uid` collisions cannot hijack or evict active peers; frames enforce `2 MiB` maxPayload, finite `version`/`versionNonce` types, `1.2 MB` ciphertext limits, `40` peers/room, and `500` active rooms.
5. **External Library Protocol Check**: `#addLibrary=` URL imports accept `https://` URLs only and scrub `?addLibrary`/`#addLibrary`/`#token` query/hash entries after load while preserving unrelated parameters.

