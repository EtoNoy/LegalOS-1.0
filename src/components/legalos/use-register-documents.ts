import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { findRegisterDocuments } from "@/lib/legalos/register-documents.functions";
export function useRegisterDocuments(
  firmId: string,
  matterId: string,
  initial: { id: string; name: string }[],
  links: (string | null)[],
) {
  const ids = [
    ...new Set(links.filter((id): id is string => !!id && !initial.some((d) => d.id === id))),
  ].sort();
  const find = useServerFn(findRegisterDocuments);
  const extra = useQuery({
    queryKey: ["firm", firmId, "linked-documents", matterId, ids],
    queryFn: ({ signal }) =>
      find({ data: { firmId, matterId, search: "", offset: 0, ids }, signal }),
    enabled: ids.length > 0,
    gcTime: 0,
    retry: false,
  });
  return extra.isSuccess ? [...initial, ...extra.data.documents] : initial;
}
