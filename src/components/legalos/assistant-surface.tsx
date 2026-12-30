import "./assistant.css";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Maximize2, Sparkles, X } from "lucide-react";

export function AssistantSurface({
  page,
  firm,
  close,
  expand,
  children,
}: {
  page: boolean;
  firm: string;
  close: () => void;
  expand: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    if (page) panel.show();
    else panel.showModal();
    panel.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
    return () => panel.close();
  }, [page]);
  return (
    <dialog
      ref={ref}
      className={page ? "ask-shell ask-page" : "ask-shell ask-popup"}
      aria-label="Ask LegalOS"
      aria-modal={!page}
      onCancel={(e) => {
        e.preventDefault();
        if (!page) close();
      }}
      onClick={(event) => {
        if (!page && event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <header className="ask-bar">
        <span className="ask-brand">
          <Sparkles size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <h1>Ask LegalOS</h1>
          <p className="truncate">{firm}</p>
        </div>
        {!page && (
          <>
            <button
              type="button"
              onClick={expand}
              aria-label="Open full page"
              title="Open full page"
            >
              <Maximize2 size={16} />
              <span className="hidden sm:inline">Full page</span>
            </button>
            <button type="button" onClick={close} aria-label="Close assistant">
              <X size={18} />
            </button>
          </>
        )}
      </header>
      {children}
    </dialog>
  );
}
