import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/legalos/data";

// The authenticated layout owns the assistant so its state survives expansion.
export const Route = createFileRoute("/_authenticated/ask")({
  head: () => pageHead("Ask LegalOS", "Search authorised records and review matter evidence."),
  component: () => null,
});
