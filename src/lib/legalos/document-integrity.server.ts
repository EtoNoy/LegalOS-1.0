import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Scope = { firmId: string; documentId: string; versionId: string };
type Client = SupabaseClient<Database>;
const maxBytes = 50 * 1024 * 1024;
const active = new Set<string>();

async function readVersion(client: Client, scope: Scope, signal: AbortSignal) {
  const { firmId, documentId, versionId } = scope;
  const { data, error } = await client
    .from("document_versions")
    .select("storage_path,file_size,content_sha256")
    .eq("firm_id", firmId)
    .eq("document_id", documentId)
    .eq("id", versionId)
    .eq("status", "available")
    .is("storage_cleaned_at", null)
    .abortSignal(signal)
    .maybeSingle();
  if (error || !data) throw new Error("Version unavailable");
  const parts = data.storage_path.split("/");
  if (
    parts.length < 3 ||
    parts[0] !== firmId ||
    parts[1] !== documentId ||
    parts.some((part) => !part || part === "." || part === ".." || /[\\?#%]/.test(part))
  ) {
    throw new Error("Unsupported object path");
  }
  if (
    data.file_size !== null &&
    (!Number.isSafeInteger(data.file_size) || data.file_size <= 0 || data.file_size > maxBytes)
  ) {
    throw new Error("Invalid size");
  }
  if (data.content_sha256 !== null && !/^[a-f0-9]{64}$/.test(data.content_sha256))
    throw new Error("Invalid digest");
  return data;
}

// Storage GET runs under the caller's JWT. No signed URL, object path or file
// content leaves this handler. This comparison confers no scan or release state.
export async function verifyStoredVersion(
  client: Client,
  scope: Scope,
  userId: string,
  signal: AbortSignal,
) {
  if (active.has(userId) || active.size >= 3)
    throw new Error("File checks are busy. Try again shortly.");
  active.add(userId);
  try {
    signal.throwIfAborted();
    const access = await client.rpc("is_firm_member", { _firm: scope.firmId }).abortSignal(signal);
    if (access.error || !access.data) throw new Error("Unavailable");
    const before = await readVersion(client, scope, signal);
    const storage = await client.storage
      .from("legal-documents")
      .download(before.storage_path, {}, { cache: "no-store", signal })
      .asStream();
    if (storage.error || !storage.data) throw new Error("Unavailable");
    const reader = storage.data.getReader();
    const hash = sha256.create();
    let size = 0;
    const stop = () => {
      void reader.cancel().catch(() => undefined);
    };
    signal.addEventListener("abort", stop, { once: true });
    try {
      signal.throwIfAborted();
      while (true) {
        const { done, value } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) throw new Error("Too large");
        hash.update(value);
      }
    } catch (error) {
      stop();
      throw error;
    } finally {
      signal.removeEventListener("abort", stop);
      reader.releaseLock();
    }
    if (!size) throw new Error("Empty object");
    const digest = bytesToHex(hash.digest());
    // Recheck RLS and the exact immutable version after the potentially long read.
    const after = await readVersion(client, scope, signal);
    signal.throwIfAborted();
    if (
      before.storage_path !== after.storage_path ||
      before.file_size !== after.file_size ||
      before.content_sha256 !== after.content_sha256
    )
      throw new Error("Version changed");
    const differs =
      (before.file_size !== null && size !== before.file_size) ||
      (before.content_sha256 !== null && digest !== before.content_sha256);
    const outcome = differs
      ? ("different" as const)
      : before.content_sha256 && before.file_size
        ? ("match" as const)
        : ("incomplete" as const);
    return { outcome, digest, size, checkedAt: new Date().toISOString() };
  } catch {
    throw new Error(
      "File check unavailable. Refresh the document and confirm your access before retrying.",
    );
  } finally {
    active.delete(userId);
  }
}
