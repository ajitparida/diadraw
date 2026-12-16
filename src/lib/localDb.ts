import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { LocalSceneRecord, ThemePreference } from "../types/studio";

interface DiaDrawDB extends DBSchema {
  scenes: {
    key: string;
    value: LocalSceneRecord;
  };
  preferences: {
    key: string;
    value: {
      key: string;
      value: unknown;
    };
  };
}

const DB_NAME = "diadraw-studio-db";
const DB_VERSION = 1;
export const GUEST_SCRATCHPAD_ID = "guest-scratchpad";

let dbPromise: Promise<IDBPDatabase<DiaDrawDB>> | null = null;

function getDb(): Promise<IDBPDatabase<DiaDrawDB>> {
  if (!dbPromise) {
    dbPromise = openDB<DiaDrawDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("scenes")) {
          db.createObjectStore("scenes", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("preferences")) {
          db.createObjectStore("preferences", { keyPath: "key" });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveLocalScene(record: LocalSceneRecord): Promise<void> {
  try {
    const db = await getDb();
    await db.put("scenes", record);
  } catch (err) {
    console.warn("IndexedDB save skipped:", err);
  }
}

export async function getLocalScene(id: string): Promise<LocalSceneRecord | undefined> {
  try {
    const db = await getDb();
    return await db.get("scenes", id);
  } catch {
    return undefined;
  }
}

export async function listDirtyLocalScenes(): Promise<LocalSceneRecord[]> {
  try {
    const db = await getDb();
    const all = await db.getAll("scenes");
    return all.filter((s) => s.dirty && s.id !== GUEST_SCRATCHPAD_ID);
  } catch {
    return [];
  }
}

export async function getPreference<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await getDb();
    const row = await db.get("preferences", key);
    return row ? (row.value as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function setPreference<T>(key: string, value: T): Promise<void> {
  try {
    const db = await getDb();
    await db.put("preferences", { key, value });
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export async function getSavedThemePreference(): Promise<ThemePreference> {
  return getPreference<ThemePreference>("theme", "system");
}

export async function saveThemePreference(theme: ThemePreference): Promise<void> {
  return setPreference("theme", theme);
}

export async function getSavedPersonalLibrary<T = unknown>(): Promise<T[]> {
  return getPreference<T[]>("personalLibrary", []);
}

export async function savePersonalLibrary<T = unknown>(items: readonly T[]): Promise<void> {
  return setPreference("personalLibrary", items);
}
