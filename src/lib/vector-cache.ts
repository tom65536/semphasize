import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export const MAX_CACHE_BYTES = 50 * 1024 * 1024;

interface Entry {
  key: string;
  vector: Float32Array;
  used: number;
}

interface Schema extends DBSchema {
  vectors: { key: string; value: Entry; indexes: { used: number } };
}

export async function cacheKey(modelId: string, text: string): Promise<string> {
  const data = new TextEncoder().encode(`${modelId}\n${text}`);
  return toHex(await crypto.subtle.digest("SHA-256", data));
}

export function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const sizeOf = (entry: Entry): number => entry.vector.byteLength + entry.key.length * 2;

/** Embeddings in IndexedDB, least recently used entries are removed first. */
export class VectorCache {
  private database: Promise<IDBPDatabase<Schema>> | undefined;
  private bytes: number | undefined;
  private clock = 0;

  constructor(
    private readonly maxBytes = MAX_CACHE_BYTES,
    private readonly name = "semphasize",
  ) {}

  private open(): Promise<IDBPDatabase<Schema>> {
    this.database ??= openDB<Schema>(this.name, 1, {
      upgrade(db) {
        db.createObjectStore("vectors", { keyPath: "key" }).createIndex("used", "used");
      },
    });
    return this.database;
  }

  /** Strictly increasing, so that the order of use is unambiguous. */
  private now(): number {
    return (this.clock = Math.max(Date.now(), this.clock + 1));
  }

  async get(keys: readonly string[]): Promise<(Float32Array | undefined)[]> {
    const db = await this.open();
    const tx = db.transaction("vectors", "readwrite");
    const result = await Promise.all(
      keys.map(async (key) => {
        const entry = await tx.store.get(key);
        if (entry) await tx.store.put({ ...entry, used: this.now() });
        return entry?.vector;
      }),
    );
    await tx.done;
    return result;
  }

  async set(items: readonly { key: string; vector: Float32Array }[]): Promise<void> {
    const db = await this.open();
    const tx = db.transaction("vectors", "readwrite");
    if (this.bytes === undefined) {
      this.bytes = (await tx.store.getAll()).reduce((sum, entry) => sum + sizeOf(entry), 0);
    }
    for (const { key, vector } of items) {
      const entry = { key, vector, used: this.now() };
      const old = await tx.store.get(key);
      this.bytes += sizeOf(entry) - (old ? sizeOf(old) : 0);
      await tx.store.put(entry);
    }
    let cursor = await tx.store.index("used").openCursor();
    while (cursor && this.bytes > this.maxBytes) {
      this.bytes -= sizeOf(cursor.value);
      await cursor.delete();
      cursor = await cursor.continue();
    }
    await tx.done;
  }

  async clear(): Promise<void> {
    await (await this.open()).clear("vectors");
    this.bytes = 0;
  }
}
