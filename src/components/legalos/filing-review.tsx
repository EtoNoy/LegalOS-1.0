import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { validateNewUpload } from "@/lib/legalos/document-file-signature";

export function useFilingReview(files: File[], enabled: boolean, resetPage: () => void) {
  const generation = useRef({ value: 0 }).current;
  const [issues, setIssues] = useState(() => new WeakMap<File, string>());
  const [checked, setChecked] = useState<WeakSet<File>>();
  const [progress, setProgress] = useState<number>();
  const [search, setSearch] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(false);

  useEffect(() => {
    setProgress(undefined);
    setSearch("");
    setOnlyIssues(false);
    return () => {
      generation.value++;
    };
  }, [enabled, files, generation]);

  const problems = useMemo(() => files.filter((file) => issues.has(file)), [files, issues]);
  const filtered = enabled && (onlyIssues || !!search.trim());
  const visible = useMemo(() => {
    if (!filtered) return files;
    const term = search.trim().normalize("NFKC").toLowerCase();
    return (onlyIssues ? problems : files).filter((file) =>
      file.name.normalize("NFKC").toLowerCase().includes(term),
    );
  }, [files, filtered, onlyIssues, problems, search]);

  const running = enabled && progress !== undefined;
  const cancel = () => {
    generation.value++;
    setProgress(undefined);
  };
  async function inspect() {
    const id = ++generation.value;
    const failures = new WeakMap<File, string>();
    setProgress(0);
    // Validate sequentially so many large files cannot saturate browser memory.
    for (const [i, file] of files.entries()) {
      try {
        await validateNewUpload(file);
      } catch (error) {
        const message = error instanceof Error && error.constructor === Error ? error.message : "";
        failures.set(
          file,
          /^(Select a nonempty|Choose a filename|The file contents)/.test(message)
            ? message
            : "Unable to read this file. Check access and select it again.",
        );
      }
      if (generation.value !== id) return;
      if ((i + 1) % 50 === 0) {
        setProgress(i + 1);
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (generation.value !== id) return;
      }
    }
    setIssues(failures);
    setChecked(new WeakSet(files));
    setProgress(undefined);
    setOnlyIssues(files.some((file) => failures.has(file)));
    setSearch("");
    resetPage();
  }

  const controls = enabled && files.length > 0 && (
    <section aria-label="Review filing queue" className="filing-review">
      <div className="heading-actions">
        <input
          type="search"
          className="field"
          aria-label="Find a queued file"
          placeholder="Find a queued file"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            resetPage();
          }}
        />
        {running ? (
          <Button size="sm" variant="outline" onClick={cancel}>
            Stop checking
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={inspect}>
            Check all files
          </Button>
        )}
        {problems.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            aria-pressed={onlyIssues}
            onClick={() => {
              setOnlyIssues(!onlyIssues);
              resetPage();
            }}
          >
            Needs attention ({problems.length})
          </Button>
        )}
        {filtered && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearch("");
              setOnlyIssues(false);
              resetPage();
            }}
          >
            Show all files
          </Button>
        )}
      </div>
      <small>
        Check size and format on this device before filing. This does not scan for malware.
      </small>
      {running && <progress aria-label="Files checked" value={progress} max={files.length} />}
      <div role="status">
        {running
          ? `Checking files · ${progress} of ${files.length}`
          : problems.length
            ? "Remove or replace flagged files before uploading."
            : checked && files.every((file) => checked.has(file))
              ? "All files passed size and format checks."
              : null}
        {filtered && (
          <div>
            Showing {visible.length} of {files.length}. Show all files to upload the queue.
          </div>
        )}
      </div>
    </section>
  );
  return {
    controls,
    visible,
    issues,
    blocked: running || filtered || (enabled && problems.length > 0),
  };
}
