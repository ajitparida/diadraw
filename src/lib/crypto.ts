// End-to-End Encryption helpers using browser Web Crypto API (AES-GCM 256-bit).
// Keys live strictly in the URL #hash fragment and are never transmitted to servers.

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function generateEncryptionKeyString(): Promise<string> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  return toBase64Url(raw);
}

export async function importEncryptionKey(keyStr: string): Promise<CryptoKey> {
  const raw = fromBase64Url(keyStr);
  return crypto.subtle.importKey(
    "raw",
    raw.buffer as ArrayBuffer,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptPayload(
  data: unknown,
  key: CryptoKey
): Promise<{ iv: string; ciphertext: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    encoded
  );
  return {
    iv: toBase64Url(iv),
    ciphertext: toBase64Url(new Uint8Array(encrypted)),
  };
}

export async function decryptPayload<T>(
  ivStr: string,
  ciphertextStr: string,
  key: CryptoKey
): Promise<T> {
  const iv = fromBase64Url(ivStr);
  const ciphertext = fromBase64Url(ciphertextStr);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    ciphertext.buffer as ArrayBuffer
  );
  const json = new TextDecoder().decode(decrypted);
  return JSON.parse(json) as T;
}

export function parseHashKey(hash: string): string | null {
  if (!hash) return null;
  const cleaned = hash.startsWith("#") ? hash.slice(1) : hash;
  const params = new URLSearchParams(cleaned);
  return params.get("key");
}

export function buildEncryptedLink(
  mode: "room" | "share",
  id: string,
  keyString: string
): string {
  const url = new URL(window.location.href);
  url.search = mode === "room" ? `?room=${encodeURIComponent(id)}` : `?share=${encodeURIComponent(id)}`;
  url.hash = `key=${encodeURIComponent(keyString)}`;
  return url.toString();
}
