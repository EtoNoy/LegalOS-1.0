import { fileQueueKey } from "./filing-queue";

export type Pending = {
  destination: string;
  digest?: string;
  id: string;
  version_id: string;
  storage_path: string;
  mime_type: string;
};
export type FilingDetails = {
  scope: "general" | "client" | "matter";
  client: string;
  matter: string;
  folderId: string;
  category: string;
  description: string;
  tags: string;
};
type Fields = Record<string, string>;
type Entry = {
  name: string;
  type: string;
  modified: number;
  size?: number;
  category?: string | undefined;
  status?: string | undefined;
  description?: string | undefined;
  tags?: string | undefined;
};
type Step = Pending | "creating" | "done" | null;
type Packet = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer; expires: number };
const prefix = "legalos:filing:1:";
let sessionEpoch = 0;
const ttl = 12 * 3600000;
const enc = new TextEncoder();
const bytes = (v: unknown) => enc.encode(JSON.stringify(v)).buffer;
const decode = <T>(v: ArrayBuffer): T => JSON.parse(new TextDecoder().decode(v));
const interrupted =
  "A previous upload may have started. Check the library before discarding this recovery copy.";
function storage() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("legalos-filing-v1", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("queue").createIndex("expiry", "expires");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}
async function access<T>(
  run: (store: IDBObjectStore) => IDBRequest<T>,
  mode: IDBTransactionMode = "readonly",
) {
  const db = await storage();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("queue", mode);
      tx.onabort = () => reject(tx.error ?? Error("Recovery storage unavailable"));
      const request = run(tx.objectStore("queue"));
      tx.oncomplete = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}
export async function purgeExpired() {
  await access((s) => {
    const cursor = s.index("expiry").openCursor(IDBKeyRange.upperBound(Date.now()));
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (c) {
        c.delete();
        c.continue();
      }
    };
    return cursor;
  }, "readwrite");
}
export function hasRecovery(scope: string) {
  try {
    return !!sessionStorage.getItem(prefix + scope);
  } catch {
    return false;
  }
}
export function forgetRecovery(scope: string) {
  const slot = prefix + scope;
  const raw = sessionStorage.getItem(slot);
  sessionStorage.removeItem(slot);
  if (raw) {
    let id;
    try {
      ({ id } = JSON.parse(raw));
    } catch {
      return;
    }
    if (typeof id === "string" && /^[a-f0-9-]{36}$/.test(id))
      void access((s) => s.delete(IDBKeyRange.bound(id + ":", id + ":\uffff")), "readwrite").catch(
        () => {},
      );
  }
}
export function forgetAllRecovery() {
  sessionEpoch++;
  try {
    for (const k of Object.keys(sessionStorage))
      if (k.startsWith(prefix)) forgetRecovery(k.slice(prefix.length));
  } catch {
    /* Storage blocked. */
  }
}

export async function recovery(scope: string, create = false) {
  const epoch = sessionEpoch;
  const slot = prefix + scope;
  if (create && hasRecovery(scope)) throw Error("Review the previous filing queue first.");
  const raw = create
    ? JSON.stringify({
        id: crypto.randomUUID(),
        key: Array.from(crypto.getRandomValues(new Uint8Array(32))),
        expires: Date.now() + ttl,
      })
    : sessionStorage.getItem(slot);
  if (!raw) throw Error("This queue has expired.");
  const { id, key, expires } = JSON.parse(raw);
  const secret = await crypto.subtle.importKey("raw", new Uint8Array(key), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  const check = () => {
    if (Date.now() >= expires || sessionStorage.getItem(slot) !== raw)
      throw Error("Recovery expired or discarded. Review your files.");
  };
  const aad = (part: string) => enc.encode(JSON.stringify([scope, id, expires, part]));
  async function encrypt(part: string, v: ArrayBuffer): Promise<Packet> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad(part) },
      secret,
      v,
    );
    if (epoch !== sessionEpoch) throw Error("Session changed");
    if (!create || ready) check();
    return { iv, data, expires };
  }
  async function put(part: string, v: ArrayBuffer, remove?: string) {
    const packet = await encrypt(part, v);
    await access((s) => {
      check();
      // Keep the completion marker and release the encrypted file atomically.
      const request = s.put(packet, id + ":" + part);
      if (remove) s.delete(id + ":" + remove);
      return request;
    }, "readwrite");
  }
  async function decrypt(part: string, packet: Packet) {
    if (!packet) throw Error("Recovery incomplete");
    return crypto.subtle.decrypt(
      { name: "AES-GCM", iv: packet.iv, additionalData: aad(part) },
      secret,
      packet.data,
    );
  }
  async function get(part: string) {
    check();
    return decrypt(part, await access((s) => s.get(id + ":" + part)));
  }

  // Read each bounded group in one snapshot. Older manifests lack sizes and
  // therefore use a single entry per transaction to bound decrypted data.
  async function* readEntries(entries: Entry[]) {
    let start = 0;
    while (start < entries.length) {
      check();
      let size = 0;
      let end = start;
      while (end < entries.length && end - start < 64) {
        const next = entries[end]!.size ?? Infinity;
        if (end > start && size + next > 4 * 1024 * 1024) break;
        size += next;
        end++;
      }
      const requests: { step: IDBRequest<Packet>; file: IDBRequest<Packet> }[] = [];
      await access((store) => {
        for (let i = start; i < end; i++)
          requests.push({
            step: store.get(id + ":step" + i),
            file: store.get(id + ":file" + i),
          });
        return requests[0]!.step;
      });
      check();
      for (const [offset, request] of requests.entries()) {
        const i = start + offset;
        const step = decode<Step>(await decrypt("step" + i, request.step.result));
        if (step === "done") continue;
        const data = await decrypt("file" + i, request.file.result);
        const entry = entries[i]!;
        if (entry.size !== undefined && data.byteLength !== entry.size)
          throw Error("Recovery incomplete");
        yield { i, entry, step, data };
      }
      start = end;
    }
  }

  let ready = !create;
  let attempted = false;
  const indices = new WeakMap<File, number>();
  const stages = new WeakMap<File, Step>();
  return {
    id,
    async save(
      files: File[],
      details: FilingDetails,
      fields: { category: Fields; description: Fields; tags: Fields; status: Fields },
      pending: Record<string, Pending>,
      progress?: (saved: number) => void,
    ) {
      if (!create || ready || attempted || !files.length) throw Error("Invalid queue");
      attempted = true;
      if (files.reduce((n, file) => n + file.size, 0) > 256 * 1024 * 1024)
        throw Error("Queue exceeds the reload protection limit.");
      const batch: [string, Packet][] = [];
      let buffered = 0;
      async function flush() {
        if (!batch.length) return;
        await access((store) => {
          if (epoch !== sessionEpoch || Date.now() >= expires) throw Error("Session expired");
          const first = batch[0]!;
          const request = store.put(first[1], id + ":" + first[0]);
          for (const [part, packet] of batch.slice(1)) store.put(packet, id + ":" + part);
          return request;
        }, "readwrite");
        batch.length = 0;
        buffered = 0;
      }
      try {
        const entries: Entry[] = [];
        for (const [i, file] of files.entries()) {
          const k = fileQueueKey(file);
          entries.push({
            name: file.name,
            type: file.type,
            modified: file.lastModified,
            size: file.size,
            category: fields.category[k],
            description: fields.description[k],
            tags: fields.tags[k],
            status: fields.status[k],
          });
          indices.set(file, i);
          const step = pending[k] ?? null;
          stages.set(file, step);
          if (buffered + file.size > 4 * 1024 * 1024) await flush();
          batch.push(["file" + i, await encrypt("file" + i, await file.arrayBuffer())]);
          batch.push(["step" + i, await encrypt("step" + i, bytes(step))]);
          buffered += file.size;
          if (batch.length >= 128 || buffered >= 4 * 1024 * 1024) {
            await flush();
            progress?.(i + 1);
          }
        }
        batch.push(["manifest", await encrypt("manifest", bytes({ entries, details }))]);
        await flush();
        if (epoch !== sessionEpoch || hasRecovery(scope))
          throw Error("Session changed or another queue exists");
        sessionStorage.setItem(slot, raw);
        ready = true;
      } catch (error) {
        // Failed saves never publish a session key. Clean this attempt only.
        await access(
          (s) => s.delete(IDBKeyRange.bound(id + ":", id + ":\uffff")),
          "readwrite",
        ).catch(() => {});
        throw error;
      }
    },
    async restore() {
      const { entries, details } = decode<{ entries: Entry[]; details: FilingDetails }>(
        await get("manifest"),
      );
      const files: File[] = [],
        pending: Record<string, Pending> = {},
        category: Fields = {},
        description: Fields = {},
        tags: Fields = {},
        status: Fields = {};
      for await (const { i, entry, step, data } of readEntries(entries)) {
        const file = new File([data], entry.name, {
          type: entry.type,
          lastModified: entry.modified,
        });
        files.push(file);
        indices.set(file, i);
        stages.set(file, step);
        const k = fileQueueKey(file);
        if (step && step !== "creating") pending[k] = step;
        for (const [key, map] of Object.entries({ category, description, tags, status })) {
          const value = entry[key as keyof Entry];
          if (typeof value === "string") map[k] = value;
        }
      }
      check();
      return { files, details, pending, category, description, tags, status };
    },
    async start(file: File, pending?: Pending) {
      check();
      const i = indices.get(file);
      if (i === undefined) throw Error("Unknown queue item");
      const step = decode<Step>(await get("step" + i));
      if (
        step === "creating" ||
        step === "done" ||
        JSON.stringify(step) !== JSON.stringify(stages.get(file)) ||
        JSON.stringify(step) !== JSON.stringify(pending ?? null)
      )
        throw Error(interrupted);
      if (!step) {
        await put("step" + i, bytes("creating"));
        stages.set(file, "creating");
      }
    },
    async mark(file: File, step: Step) {
      const i = indices.get(file);
      if (i === undefined) throw Error("Unknown queue item");
      await put("step" + i, bytes(step), step === "done" ? "file" + i : undefined);
      stages.set(file, step);
    },
  };
}
export type Recovery = Awaited<ReturnType<typeof recovery>>;
