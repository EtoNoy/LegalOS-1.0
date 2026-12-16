/** SHA-256 content identity for document integrity and duplicate detection. */
export async function calculateDocumentSha256(file: File): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure file verification is unavailable in this browser. Use a secure browser connection and try again.');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
