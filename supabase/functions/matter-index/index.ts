import { afterScan, textSegment, windowBatch, passages, Unsupported } from "./passages.ts";
import { readPdf, hostedPdfLimit } from "./pdf.ts";
import { createClient } from "npm:@supabase/supabase-js@2.95.3";
import { extract, fileLimit } from "./extract.ts";
import { cancelRequestBody, readJsonBody } from "./body.ts";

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
  segment: string[] | null;
  total: number | null;
  attempt: number;
  offset: number;
  pdfPage: number;
  pageOffset: number;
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
  function plain(text: string) {
    const pieces = passages([text]);
    const batch = pieces
      .slice(job.offset, job.offset + 2)
      .map(({ body }) => ({ body, page: null, pageEnd: false }));
    return { batch, total: null, gap: null, more: job.offset + batch.length < pieces.length };
  }
  if (!job.version) return plain(job.description);
  if (
    !job.path.startsWith(job.firm + "/" + job.doc + "/") ||
    job.path.split("/").some((p) => !p || p === "." || p === ".." || /[\\?#%]/.test(p))
  )
    throw new Unsupported("path");
  if (
    !job.digest ||
    !job.size ||
    job.size > (/\.pdf$/i.test(job.filename) ? hostedPdfLimit : fileLimit) ||
    !/[.](txt|csv|docx|pdf)$/i.test(job.filename)
  )
    throw new Unsupported("format");
  const limit = job.attempt >= 3 ? 1 : job.attempt === 2 ? 2 : 4;
  if (job.segment?.length && job.total && /\.pdf$/i.test(job.filename)) {
    return windowBatch(job.segment, job.pdfPage, job.pageOffset, job.total, job.offset, limit);
  }
  const { data, error } = await client.storage.from("legal-documents").download(job.path);
  if (error || !data || data.size !== job.size) throw Error("storage");
  const buffer = await data.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
  if (digest !== job.digest) throw new Unsupported("digest");
  const bytes = new Uint8Array(buffer);
  if (/\.pdf$/i.test(job.filename)) {
    const { pages, count } = await readPdf(
      bytes.slice(),
      AbortSignal.timeout(15000),
      job.pdfPage,
      job.attempt >= 3 ? 1 : 128,
      job.attempt === 1,
    );
    if (!pages[0]!.trim()) {
      const { recognise } = await import("./ocr.ts");
      try {
        pages[0] = (await recognise(bytes, [job.pdfPage - 1]))[0]!;
        scanned.add(job.pdfPage);
      } catch (error) {
        if (!(error instanceof Unsupported) || error.message !== "empty" || job.pageOffset)
          throw error;
        return { batch: [], gap: job.pdfPage, total: count, more: job.pdfPage < count };
      }
    }
    const result = windowBatch(scanned.size ? pages.slice(0, 1) : pages, job.pdfPage, job.pageOffset, count, job.offset, limit);
    // OCR must retain scan provenance and is never cached as digital text.
    return { ...result, segment: scanned.size ? afterScan(pages, result.batch.at(-1)?.pageEnd === true) : textSegment(pages) };
  }
  return plain(extract(bytes, job.filename).join("\n"));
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
  let total: number | null = null;
  let segment: string[] | null = null;
  let gap: number | null = null;
  const started = Date.now();
  let stage = "extraction";
  try {
    const scanned = new Set<number>();
    const result = await read(job, scanned, service);
    if ("segment" in result && Array.isArray(result.segment)) segment = result.segment;
    more = result.more;
    total = result.total;
    gap = result.gap;
    stage = "embedding";
    for (const item of result.batch) {
      if (total && chunks.length && Date.now() - started > 35000) {
        more = true;
        break;
      }
      chunks.push({
        ...item,
        ocr: item.page !== null && scanned.has(item.page),
        embedding: await embed(item.body),
      });
    }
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
    _chunks: failure ? null : { offset: job.offset, total, segment, gap, more, parts: chunks },
    _failure: failure,
  });
  return reply({ accepted: completed.data === true }, completed.error ? 500 : 200);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    await cancelRequestBody(req);
    return reply({}, 400);
  }
  const declaredLength = req.headers.get("content-length");
  if (declaredLength !== null) {
    const validLength = /^\d+$/.test(declaredLength);
    const length = Number(declaredLength);
    if (!validLength || !Number.isSafeInteger(length) || length > 4096) {
      await cancelRequestBody(req);
      return reply({}, 400);
    }
  }
  let parsed: unknown;
  try {
    parsed = await readJsonBody(req, 4096);
  } catch {
    return reply({}, 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return reply({}, 400);
  const body = parsed as Record<string, unknown>;
  try {
    if (typeof body.ticket === "string" && uuid.test(body.ticket)) return await work(body.ticket);
    const { firmId, matterId, prompt } = body;
    if (
      typeof firmId !== "string" ||
      !uuid.test(firmId) ||
      (body.scope !== "firm" && (typeof matterId !== "string" || !uuid.test(matterId))) ||
      typeof prompt !== "string" ||
      !prompt.trim() ||
      prompt.length > 500
    )
      return reply({}, 400);
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") || "" } },
      auth: { persistSession: false },
    });
    if (body.scope === "firm") {
      if (typeof body.terms !== "string" || body.terms.length < 2 || body.terms.length > 500)
        return reply({}, 400);
      const role = await client.rpc("has_firm_role", {
        _firm: firmId,
        _roles: ["owner", "solicitor"],
      });
      if (role.error || role.data !== true) return reply({}, 403);
      const hits = await client.rpc("ai_firm_evidence", {
        _firm: firmId,
        _query: await embed(prompt),
        _terms: body.terms,
      });
      return hits.error ? reply({}, 403) : reply(hits.data);
    }
    if (typeof matterId !== "string" || !uuid.test(matterId)) return reply({}, 400);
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
      _query: await embed(
        /^page [0-9]+$/.test(prompt) &&
          typeof body.question === "string" &&
          body.question.trim() &&
          body.question.length <= 500
          ? body.question
          : prompt,
      ),
      _terms: prompt,
    });
    if (matches.error) return reply({}, 403);
    return reply(matches.data);
  } catch {
    return reply({}, 500);
  }
});
