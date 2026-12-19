import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { findRegisterDocuments } from "@/lib/legalos/register-documents.functions";
import { ProfilePages } from "./profile-pages";

type Option = { id: string; name: string };
type Props = {
  firmId: string;
  matterId: string;
  documents: Option[];
  label: string;
  value: string;
  change: (id: string) => void;
  disabled?: boolean;
};
export function RegisterDocument({
  firmId,
  matterId,
  documents,
  label,
  value,
  change,
  disabled,
}: Props) {
  const [open, toggle] = useState(false);
  const [term, write] = useState("");
  const [search, set] = useState("");
  const [offset, page] = useState(0);
  const find = useServerFn(findRegisterDocuments);
  const query = useQuery({
    queryKey: ["firm", firmId, "register-documents", matterId, search, offset],
    queryFn: ({ signal }) => find({ data: { firmId, matterId, search, offset }, signal }),
    enabled: open,
    gcTime: 0,
    retry: false,
  });
  function run() {
    page(0);
    set(term.trim());
  }
  return (
    <div className="min-w-0 space-y-2">
      <label>
        {label}
        <select
          className="select-field"
          value={value}
          disabled={disabled}
          onChange={(event) => {
            change(event.target.value);
            toggle(false);
          }}
        >
          <option value="">Not linked</option>
          {value && !documents.some((d) => d.id === value) && (
            <option value={value}>Linked document · {value.slice(0, 8)}</option>
          )}
          {documents.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {doc.name}
            </option>
          ))}
        </select>
      </label>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {open ? "Close finder" : "Find across matter"}
      </Button>
      {open && (
        <div className="space-y-2 rounded-md border p-3">
          <input
            className="field"
            type="search"
            aria-label="Search all matter documents"
            maxLength={100}
            placeholder="Document name"
            value={term}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                run();
              }
            }}
          />
          <Button type="button" variant="outline" size="sm" onClick={run}>
            Search documents
          </Button>
          {query.isError ? (
            <p role="alert">
              Documents unavailable.{" "}
              <Button type="button" size="sm" onClick={() => query.refetch()}>
                Retry
              </Button>
            </p>
          ) : query.isPending ? (
            <p role="status">Loading documents…</p>
          ) : (
            <>
              <p role="status">
                {query.data.total} documents{" "}
                {search ? "matching “" + search + "”" : "in this matter"}
              </p>
              {query.data.documents.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-3 border-t py-2">
                  <span className="break-words">
                    {d.name}
                    <small className="block">
                      {d.category || "Uncategorised"} · {d.created_at.slice(0, 10)} ·{" "}
                      {d.id.slice(0, 8)}
                    </small>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    disabled={disabled}
                    aria-label={"Link " + d.name}
                    onClick={() => {
                      change(d.id);
                      toggle(false);
                    }}
                  >
                    Link
                  </Button>
                </div>
              ))}
              <ProfilePages
                label="Matter documents"
                offset={offset}
                size={20}
                shown={query.data.documents.length}
                total={query.data.total}
                change={page}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
