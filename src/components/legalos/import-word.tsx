import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { importWord, maxWordBytes } from "@/lib/legalos/word-import";
import { importText } from "@/lib/legalos/text-import";
import { type DraftBody } from "@/lib/legalos/drafts";

export function ImportWord({
  open,
}: {
  open: (doc: { title: string; id: string; revision: number; body: DraftBody }) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof importWord> & { title: string }>();
  async function read(file: File) {
    setBusy(true);
    setPreview(undefined);
    setError("");
    try {
      const plain = /\.txt$/i.test(file.name);
      if ((!plain && !/\.docx$/i.test(file.name)) || file.size > (plain ? 240000 : maxWordBytes))
        throw Error();
      setPreview({
        ...(plain ? importText : importWord)(new Uint8Array(await file.arrayBuffer())),
        title: file.name.replace(/\.(docx|txt)$/i, "").slice(0, 160) || "Imported draft",
      });
    } catch (err) {
      setError(
        err instanceof Error &&
          /^(Resolve tracked|Convert fields|No editable|Unsupported Word layout)/.test(err.message)
          ? err.message
          : "Unable to import. Choose a valid, unencrypted .docx file up to 12 MB or a short UTF-8 .txt file within draft limits.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="import-word">
      <input
        type="file"
        hidden
        ref={input}
        accept=".docx,.txt"
        aria-label="Word document"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void read(f);
        }}
      />
      <Button disabled={busy} variant="outline" onClick={() => input.current?.click()}>
        <FileUp size={16} />
        {busy ? "Reading…" : "Import Word or text"}
      </Button>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <section className="rounded-lg border p-4 space-y-3">
          <strong>{preview.title}</strong>
          <p>
            Import editable body text as a new draft. Check formatting against the original. Some
            pictures, comments, notes and complex page layouts may be omitted. The original file
            stays on your device.
          </p>
          {preview.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          <Button
            onClick={() =>
              open({
                title: preview.title,
                body: preview.body,
                id: crypto.randomUUID(),
                revision: 0,
              })
            }
          >
            Open imported draft
          </Button>{" "}
          <Button variant="outline" onClick={() => setPreview(undefined)}>
            Cancel
          </Button>
        </section>
      )}
    </div>
  );
}
