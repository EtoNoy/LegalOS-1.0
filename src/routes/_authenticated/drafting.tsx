import { starters } from "@/lib/legalos/draft-templates";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { pageHead } from "@/lib/legalos/data";
import { Drafting } from "@/components/legalos/drafting";
export const Route = createFileRoute("/_authenticated/drafting")({
  validateSearch: z.object({
    matter: z.uuid().optional(),
    start: z
      .int()
      .min(0)
      .max(starters.length - 1)
      .optional(),
  }),
  head: () => pageHead("Drafting", "Write and revise matter documents."),
  component: DraftRoute,
});
function DraftRoute() {
  const { matter, start } = Route.useSearch();
  return <Drafting matter={matter} start={start} />;
}
