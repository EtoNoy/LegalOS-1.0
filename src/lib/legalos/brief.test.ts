import { describe, expect, it, vi } from "vitest";
import { PDFDocument, degrees } from "pdf-lib";
import { pageNumbers, checkSelection } from "./brief";
import { buildBrief } from "./brief-pdf";
import { briefSources } from "./brief.functions";
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware() {
      return this;
    },
    validator(parse: (data: unknown) => unknown) {
      return {
        handler: (handler: (args: unknown) => unknown) => (args: { data: unknown }) =>
          handler({ ...args, data: parse(args.data) }),
      };
    },
  }),
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./auth-attachment", () => ({ attachFirmSession: {} }));
const entry = {
  id: crypto.randomUUID(),
  name: "Report.pdf",
  version: 2,
  versionId: crypto.randomUUID(),
  size: 1250,
  hash: "a".repeat(64),
  label: "Expert report",
  pages: "1,3",
};
const signal = new AbortController().signal;
describe("brief assembly", () => {
  it.each(["0", "3,1", "1-4", "1,1", "2-1", "1,", "1.5", "1-999999999999"])(
    "rejects invalid selection %s",
    (value) => expect(() => pageNumbers(value, 3)).toThrow(),
  );
  it("supports subsets and limits all pages", () => {
    expect(pageNumbers(" 1, 3-5 ", 6)).toEqual([1, 3, 4, 5]);
    expect(() => pageNumbers("", 251)).toThrow();
  });
  it("blocks stale, missing, duplicate and oversized versions", () => {
    for (const changed of [{ hash: "b" }, { versionId: "old" }, { size: 13 }, { name: "new" }])
      expect(() => checkSelection([entry], [{ ...entry, ...changed }])).toThrow();
    expect(() => checkSelection([entry], [])).toThrow();
    expect(() => checkSelection([entry, entry], [entry])).toThrow();
    expect(() => checkSelection([{ ...entry, size: 33554433 }], [entry])).toThrow();
  });
  it("creates two introductory pages, linked index and ordered extracts", async () => {
    const source = await PDFDocument.create();
    for (let i = 1; i <= 3; i++) source.addPage().drawText("Sample " + i);
    source.getPage(2).setRotation(degrees(90));
    const buffer = (await source.save()).buffer as ArrayBuffer;
    const read = vi.fn(async () => buffer);
    const output = await PDFDocument.load(
      await buildBrief(
        "Test",
        "Instructions",
        [entry, { ...entry, id: "other", pages: "2" }],
        read,
        signal,
      ),
    );
    expect(output.getPageCount()).toBe(5);
    expect(output.getPage(1).node.Annots()?.size()).toBe(2);
    expect(read.mock.calls).toHaveLength(2);
  });
  it("rejects interactive forms and stops before reading if cancelled", async () => {
    const source = await PDFDocument.create();
    source.getForm().createTextField("Test").addToPage(source.addPage());
    const buffer = (await source.save()).buffer as ArrayBuffer;
    const read = vi.fn(async () => buffer);
    await expect(buildBrief("Test", "", [{ ...entry, pages: "" }], read, signal)).rejects.toThrow(
      /flattened/,
    );
    await expect(buildBrief("Test", "", [entry], read, AbortSignal.abort())).rejects.toThrow();
    expect(read).toHaveBeenCalledTimes(1);
  });
});
const data = {
  firmId: crypto.randomUUID(),
  clientId: crypto.randomUUID(),
  matterId: crypto.randomUUID(),
  ids: [entry.id],
};
function fixture(deny = "", documentId: string = entry.id) {
  const rows = {
    matters: { title: "Test" },
    documents: [{ id: entry.id, name: entry.name, current_version_id: entry.versionId }],
    document_versions: [
      {
        document_id: documentId,
        id: entry.versionId,
        version_number: 2,
        file_size: 1250,
        content_sha256: entry.hash,
      },
    ],
  };
  const eq = vi.fn().mockReturnThis();
  const from = vi.fn((table: keyof typeof rows) => ({
    data: rows[table],
    count: 1,
    single: () => ({ data: deny === "matter" ? null : rows.matters }),
    eq,
    ...Object.fromEntries(
      ["select", "neq", "not", "in", "order"].map((k) => [k, vi.fn().mockReturnThis()]),
    ),
  }));
  const load = async () =>
    briefSources({
      data,
      context: { supabase: { from, rpc: (fn: string) => ({ data: fn !== deny }) } },
    } as never);
  return { eq, from, load };
}
it.each(["has_firm_role", "can_access_matter", "matter"])(
  "denies failed %s before listing documents",
  async (deny) => {
    const f = fixture(deny);
    await expect(f.load()).rejects.toThrow("Matter unavailable");
    expect(f.from).toHaveBeenCalledTimes(1);
  },
);
it("checks all scopes and version ownership", async () => {
  const f = fixture();
  expect((await f.load()).files[0]).toMatchObject({ id: entry.id, hash: entry.hash });
  for (const [key, value] of [
    ["firm_id", data.firmId],
    ["client_id", data.clientId],
    ["matter_id", data.matterId],
  ])
    expect(f.eq).toHaveBeenCalledWith(key, value);
  await expect(fixture("", "different").load()).rejects.toThrow("Selection changed");
});

describe("portable brief plans", () => {
  it("round trips draft instructions and selections without download tickets", async () => {
    const { parsePlan, savePlan } = await import("./brief-plan");
    const scope = { firmId: data.firmId, clientId: data.clientId, matterId: data.matterId };
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(savePlan(scope, [entry], "Advice"));
    });
    expect(parsePlan(text, scope)).toMatchObject({ entries: [entry], notes: "Advice" });
    for (const key of Object.keys(scope))
      expect(() => parsePlan(text, { ...scope, [key]: crypto.randomUUID() })).toThrow();
    expect(() =>
      parsePlan(JSON.stringify({ ...JSON.parse(text), signedUrl: "private" }), scope),
    ).toThrow();
  });
  it("reports changes by position, retains ranges and rejects missing documents", async () => {
    const { comparePlan } = await import("./brief-plan");
    const other = { ...entry, id: crypto.randomUUID(), name: "Another.pdf" };
    const next = { ...entry, version: 3, versionId: crypto.randomUUID() };
    const result = comparePlan([entry, other], [other, next]);
    expect(result.changes).toEqual(["Exhibit 1 · v2 → v3 · Report.pdf"]);
    expect(result.revised).toEqual([next, other]);
    expect(() => comparePlan([entry, other], [entry])).toThrow();
  });
});
