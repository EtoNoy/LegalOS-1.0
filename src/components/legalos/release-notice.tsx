import { useEffect, useState } from "react";

export function ReleaseNotice({ revision }: { revision?: string }) {
  const [message, setMessage] = useState("");
  useEffect(() => {
    let pending: AbortController | undefined;
    let last = 0;
    const failed = () =>
      setMessage("Part of LegalOS could not load. Check your connection and reload when ready.");
    const check = async () => {
      if (!revision || document.hidden || Date.now() - last < 30000) return;
      last = Date.now();
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch("/__staging/revision", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          setMessage("Staging access expired. Copy any unsaved text before reopening the site.");
          return;
        }
        if (!response.ok) return;
        const { commit } = await response.json();
        if (
          !controller.signal.aborted &&
          typeof commit === "string" &&
          /^[a-f0-9]{40}$/.test(commit) &&
          commit !== revision
        ) {
          setMessage(
            "Staging has been updated to " +
              commit.slice(0, 8) +
              ". Save your work before reloading.",
          );
        }
      } catch {
        /* A temporary network outage does not indicate a new release. */
      } finally {
        clearTimeout(timer);
      }
    };
    window.addEventListener("vite:preloadError", failed);
    if (revision) window.addEventListener("focus", check);
    return () => {
      pending?.abort();
      window.removeEventListener("focus", check);
      window.removeEventListener("vite:preloadError", failed);
    };
  }, [revision]);
  if (!message) return null;
  return (
    <aside
      role="status"
      className="fixed inset-x-3 bottom-4 z-[100] mx-auto flex max-w-xl flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm text-card-foreground shadow-lg"
    >
      <span className="flex-1 basis-64">{message}</span>
      <button className="font-semibold underline" onClick={() => window.location.reload()}>
        Reload
      </button>
      <button className="underline" onClick={() => setMessage("")}>
        Dismiss
      </button>
    </aside>
  );
}
