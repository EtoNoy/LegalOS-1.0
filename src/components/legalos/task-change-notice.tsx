import { Button } from "@/components/ui/button";

export function TaskChangeNotice({ onReload }: { onReload: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted p-3 text-sm"
    >
      <p>
        This task changed while you were editing. Copy any changes you want to keep before
        reloading.
      </p>
      <Button type="button" size="sm" variant="outline" onClick={onReload}>
        Discard draft and reload
      </Button>
    </div>
  );
}
