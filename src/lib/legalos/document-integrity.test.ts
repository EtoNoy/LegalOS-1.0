import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { verifyStoredVersion } from "./document-integrity.server";

const scope = { firmId: "firm", documentId: "record", versionId: "version" };
const row = {
  storage_path: "firm/record/opaque/private.pdf",
  file_size: 3,
  content_sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
};

function fixture() {
  const request = vi.fn<typeof fetch>();
  const client = createClient<Database>("https://storage.example.invalid", "test", {
    global: { fetch: request, headers: { Authorization: "Bearer test-session" } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const controller = new AbortController();
  const check = () => verifyStoredVersion(client, scope, "actor", controller.signal);
  return { request, check, controller };
}

it("streams the scoped Storage object and rechecks visibility before returning only the report", async () => {
  const { request, check } = fixture();
  request
    .mockResolvedValueOnce(Response.json(true))
    .mockResolvedValueOnce(Response.json([row]))
    .mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("a"));
            controller.enqueue(new TextEncoder().encode("bc"));
            controller.close();
          },
        }),
      ),
    )
    .mockResolvedValueOnce(Response.json([row]));
  expect(await check()).toEqual({
    outcome: "match",
    size: 3,
    digest: row.content_sha256,
    checkedAt: expect.any(String),
  });
  const calls = request.mock.calls;
  expect(calls).toHaveLength(4);
  for (const index of [1, 3]) {
    const url = new URL(String(calls[index]?.[0]));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      firm_id: "eq.firm",
      document_id: "eq.record",
      id: "eq.version",
      status: "eq.available",
      storage_cleaned_at: "is.null",
    });
  }
  expect(String(calls[2]?.[0])).toContain("/storage/v1/object/legal-documents/" + row.storage_path);
  expect(new Headers(calls[2]?.[1]?.headers).get("Authorization")).toBe("Bearer test-session");
  expect(calls[2]?.[1]?.cache).toBe("no-store");
});

it.each([
  ["abd", row, "different"],
  ["ab", row, "different"],
  ["abc", { ...row, file_size: null }, "incomplete"],
  ["abc", { ...row, content_sha256: null }, "incomplete"],
] as const)("compares %s against upload metadata %j", async (bytes, metadata, outcome) => {
  const { request, check } = fixture();
  request
    .mockResolvedValueOnce(Response.json(true))
    .mockResolvedValueOnce(Response.json([metadata]))
    .mockResolvedValueOnce(new Response(bytes))
    .mockResolvedValueOnce(Response.json([metadata]));
  expect((await check()).outcome).toBe(outcome);
});

it("stops before Storage for inactive, inaccessible, malformed or oversized records", async () => {
  for (const data of [
    null,
    [],
    [{ ...row, file_size: 52428801 }],
    [{ ...row, storage_path: "other/record/a.pdf" }],
    [{ ...row, content_sha256: "invalid" }],
    [{ ...row, storage_path: "firm/record/../a.pdf" }],
  ]) {
    const { request, check } = fixture();
    request.mockResolvedValueOnce(Response.json(!!data)).mockResolvedValueOnce(Response.json(data));
    await expect(check()).rejects.toThrow("File check unavailable");
    expect(request.mock.calls).toHaveLength(data ? 2 : 1);
  }
});

it("discards the computed digest after a revoked grant or changed version", async () => {
  for (const after of [[], [{ ...row, storage_path: "firm/record/other.pdf" }]]) {
    const { request, check } = fixture();
    request
      .mockResolvedValueOnce(Response.json(true))
      .mockResolvedValueOnce(Response.json([row]))
      .mockResolvedValueOnce(new Response("abc"))
      .mockResolvedValueOnce(Response.json(after));
    await expect(check()).rejects.toThrow("File check unavailable");
    expect(request).toHaveBeenCalledTimes(4);
  }
});

it("cancels a stalled body, rejects overlapping reads and frees the slot for retry", async () => {
  const { request, check, controller } = fixture();
  const cancel = vi.fn();
  request
    .mockResolvedValueOnce(Response.json(true))
    .mockResolvedValueOnce(Response.json([row]))
    .mockResolvedValueOnce(new Response(new ReadableStream({ cancel })));
  const pending = check();
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  await expect(check()).rejects.toThrow("busy");
  controller.abort();
  await expect(pending).rejects.toThrow("File check unavailable");
  expect(cancel).toHaveBeenCalled();
  const retry = fixture();
  retry.request.mockResolvedValueOnce(Response.json(false));
  await expect(retry.check()).rejects.toThrow("File check unavailable");
  expect(retry.request).toHaveBeenCalledTimes(1);
});
