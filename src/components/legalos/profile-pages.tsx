import { Button } from "@/components/ui/button";
type Props = {
  label: string;
  offset: number;
  size: number;
  shown: number;
  total: number;
  change: (offset: number) => void;
};
export function ProfilePages({ label, offset, size, shown, total, change }: Props) {
  if (!offset && shown >= total) return null;
  return (
    <nav className="flex flex-wrap items-center gap-3 py-3 text-sm" aria-label={label + " pages"}>
      <span role="status">
        {shown
          ? label + " " + (offset + 1) + "–" + (offset + shown) + " of " + total
          : "This page is empty."}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!offset}
        onClick={() => change(0)}
      >
        First
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!offset}
        onClick={() => change(Math.max(0, offset - size))}
      >
        Previous
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!shown || offset + shown >= total}
        onClick={() => change(offset + shown)}
      >
        Next
      </Button>
    </nav>
  );
}
