import { passages, Unsupported } from "./passages.ts";
import { pdfPages } from "./pdf.ts";
import { createClient } from "npm:@supabase/supabase-js@2.95.3";
import { extract, fileLimit } from "./extract.ts";

declare const Supabase: {
  ai: {
    Session: new (name: string) => {
      run(text: string, options: { mean_pool: boolean; normalize: boolean }): Promise<number[]>;
    };
  };
};
const url = Deno.env.get("SUPABASE_URL")!;
const session = new Supabase.ai.Session("gte-small");
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function embed(text: string) {
  const vector = Array.from(
    (await session.run(text, { mean_pool: true, normalize: true })) as number[],
  );
  if (vector.length !== 384 || vector.some((x) => !Number.isFinite(x)))
    throw Error("Invalid embedding");
  return vector;
}

type Job = {
  offset: number;
  lease: string;
  doc: string;
  firm: string;
  version: string | null;
  filename: string;
  path: string;
  size: number;
  digest: string;
  description: string;
};

async function read(
  job: Job,
  scanned: Set<number>,
  client: { storage: ReturnType<typeof createClient>["storage"] },
) {
  if (!job.version) return [job.description];
  if (
    !job.path.startsWith(job.firm + "/" + job.doc + "/") ||
    job.path.split("/").some((p) => !p || p === "." || p === ".." || /[\\?#%]/.test(p))
  )
    throw new Unsupported("path");
  if (
    !job.digest ||
    !job.size ||
    job.size > fileLimit ||
    !/[.](txt|csv|docx|pdf)$/i.test(job.filename)
  )
    throw new Unsupported("format");
  const { data, error } = await client.storage.from("legal-documents").download(job.path);
  if (error || !data || data.size !== job.size) throw Error("storage");
  const buffer = await data.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  if (digest !== job.digest) throw new Unsupported("digest");
  const bytes = new Uint8Array(buffer);
  if (/\.pdf$/i.test(job.filename)) {
    const pages = await pdfPages(bytes.slice(), AbortSignal.timeout(10000));
    const missing = pages.flatMap((text, i) => (text.trim() ? [] : [i]));
    if (missing.length) {
      const { recognise } = await import("./ocr.ts");
      const recovered = await recognise(bytes, missing);
      missing.forEach((i, n) => {
        pages[i] = recovered[n]!;
        scanned.add(i + 1);
      });
    }
    return pages;
  }
  return [extract(bytes, job.filename).join("\n")];
}
async function work(ticket: string) {
  // A gateway JWT alone cannot select a file. Only an unexpired database ticket can.
  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data, error } = await service.rpc("ai_claim", { _ticket: ticket });
  if (error || !data) return reply({ accepted: false }, 403);
  const job = data as Job;
  let failure = null;
  const chunks = [];
  let more = false;
  let stage = "extraction";
  try {
    const scanned = new Set<number>();
    const pieces = passages(await read(job, scanned, service));
    const batch = pieces.slice(job.offset, job.offset + 2);
    more = job.offset + batch.length < pieces.length;
    stage = "embedding";
    const pdf = job.version && /[.]pdf$/i.test(job.filename);
    for (const { body, page } of batch)
      chunks.push({
        body,
        ocr: scanned.has(page),
        page: pdf ? page : null,
        embedding: await embed(body),
      });
  } catch (e) {
    failure =
      e instanceof Unsupported
        ? e.message
        : e instanceof Error && e.message === "storage"
          ? "storage"
          : stage;
  }
  const completed = await service.rpc("ai_finish", {
    _lease: job.lease,
    _chunks: failure ? null : { offset: job.offset, more, parts: chunks },
    _failure: failure,
  });
  return reply({ accepted: completed.data === true }, completed.error ? 500 : 200);
}

Deno.serve(async (req) => {
  if (req.method !== "POST" || Number(req.headers.get("content-length") || 0) > 4096)
    return reply({}, 400);
  try {
    const body = await req.json();
    if (typeof body.ticket === "string" && uuid.test(body.ticket)) return await work(body.ticket);
    const { firmId, matterId, prompt } = body;
    if (
      !uuid.test(firmId) ||
      !uuid.test(matterId) ||
      typeof prompt !== "string" ||
      !prompt.trim() ||
      prompt.length > 500
    )
      return reply({}, 400);
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") || "" } },
      auth: { persistSession: false },
    });
    const check = await client.rpc("record_matter_ai_access", {
      _firm: firmId,
      _matter: matterId,
      _versions: [],
      _phase: "read",
    });
    if (check.error || !check.data) return reply({}, 403);
    const matches = await client.rpc("ai_match", {
      _firm: firmId,
      _matter: matterId,
      _query: await embed(prompt),
      _terms: prompt,
    });
    if (matches.error) return reply({}, 403);
    return reply(matches.data);
  } catch {
    return reply({}, 500);
  }
});
