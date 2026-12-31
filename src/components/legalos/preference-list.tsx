import { useRef } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PreferenceList({
  field,
  value,
  draft,
  disabled,
  onDraft,
  onChange,
}: {
  field: { key: string; label: string; description: string; placeholder?: string };
  value: string;
  draft: string;
  disabled: boolean;
  onDraft: (s: string) => void;
  onChange: (s: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const items = value
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const next = draft.trim();
  const entries =
    next.length > 12000
      ? []
      : next
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
  const joined = [...items, ...entries].join("\n");
  const existing = new Set(items.map((s) => s.toLowerCase()));
  const incoming = new Set(entries.map((s) => s.toLowerCase()));
  const error =
    entries.some((x) => existing.has(x.toLowerCase())) || incoming.size !== entries.length
      ? "Already added."
      : next && field.key === "reminderSchedule" && entries.some((x) => !/^\d+$/.test(x))
        ? "Enter a whole number of days."
        : next && (next.length > 12000 || joined.length > 12000)
          ? "List too long. Shorten this entry."
          : "";
  function add() {
    if (!next || error || disabled) return;
    onChange(joined);
    onDraft("");
    input.current?.focus();
  }
  const id = "setting-" + field.key;
  return (
    <div id={id} className="min-w-0 space-y-2 text-sm md:col-span-2">
      <label className="font-medium" htmlFor={id + "-input"}>
        {field.label}
      </label>
      <p id={id + "-help"} className="text-xs text-muted-foreground">
        {field.description}
      </p>
      <div className="flex gap-2">
        <input
          ref={input}
          id={id + "-input"}
          aria-describedby={id + "-help " + id + "-status"}
          aria-invalid={!!error}
          className="field min-w-0 flex-1"
          value={draft.replace(/\r?\n/g, " · ")}
          readOnly={entries.length > 1}
          maxLength={12000}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text/plain");
            if (entries.length > 1 || !/[\r\n]/.test(text)) return;
            e.preventDefault();
            const node = e.currentTarget;
            const updated =
              node.value.slice(0, node.selectionStart ?? 0) +
              text.replace(/\r\n?/g, "\n") +
              node.value.slice(node.selectionEnd ?? 0);
            onDraft(updated.trim().slice(0, 12001));
          }}
          disabled={disabled}
          placeholder={field.placeholder?.split("\n")[0] || "Add an item"}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              onDraft("");
            }
          }}
        />
        {draft && (
          <button
            type="button"
            className="px-2 text-sm underline"
            disabled={disabled}
            onClick={() => {
              onDraft("");
              input.current?.focus();
            }}
          >
            Clear
          </button>
        )}
        <Button
          type="button"
          variant="outline"
          aria-label={"Add to " + field.label}
          disabled={disabled || !next || !!error}
          onClick={add}
        >
          <Plus size={16} />
          Add{entries.length > 1 ? " " + entries.length : ""}
        </Button>
      </div>
      {entries.length > 1 && (
        <ul className="max-h-40 overflow-y-auto space-y-1 text-xs text-muted-foreground">
          {entries.map((v, i) => (
            <li key={i} className="break-words">
              {v}
            </li>
          ))}
        </ul>
      )}
      <p
        className={"text-xs " + (error ? "text-destructive" : "text-muted-foreground")}
        id={id + "-status"}
        aria-live="polite"
      >
        {error ||
          (next
            ? "Press Enter or Add to confirm. Escape clears this entry."
            : items.length + " added")}
      </p>
      <ul className="flex flex-wrap gap-2">
        {items.map((item, i) => (
          <li
            key={i + item}
            className="flex max-w-full items-center rounded-lg border bg-muted/60 pl-3"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{item}</span>
            <button
              type="button"
              disabled={disabled}
              aria-label={"Remove " + item}
              className="shrink-0 rounded-lg p-2.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              onClick={() => {
                onChange(items.filter((_, j) => i !== j).join("\n"));
                input.current?.focus();
              }}
            >
              <X size={15} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
