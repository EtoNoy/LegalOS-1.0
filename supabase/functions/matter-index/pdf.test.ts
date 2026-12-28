import { withPdfPage } from "./pdf.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("releases a PDF page after successful text extraction", async () => {
  let cleanupCount = 0;
  const page = { cleanup() { cleanupCount += 1; } };
  const result = await withPdfPage(page, async () => "extracted text");
  assert(result === "extracted text", "Page result should be returned");
  assert(cleanupCount === 1, "PDF page should be cleaned exactly once");
});

Deno.test("releases a PDF page when text extraction fails", async () => {
  let cleanupCount = 0;
  const page = { cleanup() { cleanupCount += 1; } };
  let rejected = false;
  try {
    await withPdfPage(page, async () => {
      throw new Error("synthetic extraction failure");
    });
  } catch (error) {
    rejected = error instanceof Error && error.message === "synthetic extraction failure";
  }
  assert(rejected, "Original extraction failure should propagate");
  assert(cleanupCount === 1, "Failed PDF page should still be cleaned exactly once");
});

Deno.test("releases a PDF page when extraction is aborted", async () => {
  let cleanupCount = 0;
  const page = { cleanup() { cleanupCount += 1; } };
  const controller = new AbortController();
  controller.abort();
  let rejected = false;
  try {
    await withPdfPage(page, async () => {
      controller.signal.throwIfAborted();
      return "unreachable";
    });
  } catch (error) {
    rejected = error instanceof Error && error.name === "AbortError";
  }
  assert(rejected, "Abort should propagate from page extraction");
  assert(cleanupCount === 1, "Aborted PDF page should still be cleaned exactly once");
});
