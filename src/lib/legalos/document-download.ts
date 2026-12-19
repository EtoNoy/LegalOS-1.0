import { calculateDocumentSha256 } from "./document-checksum";

type Ticket = {
  signedUrl: string;
  name: string;
  fileSize: number | null;
  contentSha256: string | null;
};

const limit = 50 * 1024 * 1024;

// Compare against the recorded upload metadata. This cannot establish that
// the uploader was trustworthy or that the bytes are safe to open.
export async function readDocumentDownload(ticket: Ticket, signal: AbortSignal) {
  const { fileSize, contentSha256 } = ticket;
  if (fileSize !== null && (!Number.isSafeInteger(fileSize) || fileSize < 0 || fileSize > limit)) {
    throw new Error("This version has an invalid or unsupported file size.");
  }
  const response = await fetch(ticket.signedUrl, {
    signal,
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (response.status !== 200 || !response.body) {
    throw new Error("Unable to retrieve this version. Request a new download.");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const mismatch = "File size differs from the recorded version. Download blocked.";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > (fileSize ?? limit)) {
        await reader.cancel();
        throw new Error(mismatch);
      }
      chunks.push(value.slice());
    }
  } finally {
    reader.releaseLock();
  }
  signal.throwIfAborted();
  if (fileSize !== null && size !== fileSize) throw new Error(mismatch);
  if (!size) throw new Error("This version is empty. Download blocked.");
  const blob = new Blob(chunks, { type: "application/octet-stream" });
  if (contentSha256 !== null && (await calculateDocumentSha256(blob)) !== contentSha256) {
    throw new Error(
      "File contents differ from the recorded fingerprint. Download blocked. Contact your firm administrator.",
    );
  }
  signal.throwIfAborted();
  return blob;
}

export async function saveDocumentDownload(ticket: Ticket, signal: AbortSignal) {
  const file = await readDocumentDownload(ticket, signal);
  signal.throwIfAborted();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = ticket.name;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
}
