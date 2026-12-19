import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readDocumentDownload, saveDocumentDownload } from "./document-download";

const ticket = {
  name: "brief.txt",
  signedUrl: "https://example.invalid/private",
  fileSize: 3,
  contentSha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
};

describe("document download checks", () => {
  const request = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("fetch", request);
    request.mockResolvedValue(new Response("abc"));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    request.mockReset();
  });

  it("compares the actual bytes and avoids credentials and caching", async () => {
    const signal = new AbortController().signal;
    const blob = await readDocumentDownload(ticket, signal);
    expect(await blob.text()).toBe("abc");
    expect(request).toHaveBeenCalledWith(
      ticket.signedUrl,
      expect.objectContaining({
        signal,
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      }),
    );
  });
  it.each([
    ["abd", /fingerprint/],
    ["ab", /size/],
    ["abcd", /size/],
  ] as const)("blocks changed content %s before saving", async (body, message) => {
    request.mockResolvedValue(new Response(body));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click");
    await expect(saveDocumentDownload(ticket, new AbortController().signal)).rejects.toThrow(
      message,
    );
    expect(click).not.toHaveBeenCalled();
  });
  it("handles legacy records and still checks known sizes", async () => {
    const legacy = { ...ticket, contentSha256: null };
    expect((await readDocumentDownload(legacy, new AbortController().signal)).size).toBe(3);
    request.mockResolvedValue(new Response("a"));
    await expect(readDocumentDownload(legacy, new AbortController().signal)).rejects.toThrow(
      /size/,
    );
  });
  it.each([206, 403, 500])("rejects HTTP %i", async (status) => {
    request.mockResolvedValue(new Response("abc", { status }));
    await expect(readDocumentDownload(ticket, new AbortController().signal)).rejects.toThrow(
      /retrieve/,
    );
  });
  it("does not deliver late responses after cancellation", async () => {
    const controller = new AbortController();
    const result = readDocumentDownload(ticket, controller.signal);
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
  });
  it("rejects unsupported sizes before requesting bytes", async () => {
    await expect(
      readDocumentDownload({ ...ticket, fileSize: 52428801 }, new AbortController().signal),
    ).rejects.toThrow(/unsupported/);
    expect(request).not.toHaveBeenCalled();
  });
});
