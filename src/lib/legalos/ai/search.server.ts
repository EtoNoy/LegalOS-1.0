import { caseSearch } from "./case-search";
import { evidenceScope, evidenceReport, assessmentPrompt, assessedText } from "./assessment";
import { describeEvidence } from "./metadata";
import { indexedSearch, coverageForMatter } from "./indexed.server";
import { analyseSources, reviewWindow } from "./comparison";
import { localAI } from "./local.server";
import { pdfPages } from "./pdf.server";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { extract, fileLimit, rank, type SourceFile } from "./extraction";
import { conversationalQuery } from "./conversation";
import { reserveGeneration } from "./generation-limit.server";
import { configuredGateway } from "./gateway.server";
import { createMatterAiService } from "./matter-ai";
import type { MatterAiResult } from "./contracts";

type Client = SupabaseClient<Database>;
type Request = {
  firmId: string;
  matterId: string;
  prompt: string;
  generate: boolean;
  assessment?: boolean | undefined;
  previousQuestions?: string[] | undefined;
  reviewed?: string | undefined;
};
const active = new Set<string>();

async function read(
  client: Client,
  path: string,
  size: number,
  digest: string,
  signal: AbortSignal,
) {
  const storage = await client.storage
    .from("legal-documents")
    .download(path, {}, { cache: "no-store", signal })
    .asStream();
  if (storage.error || !storage.data) throw Error("Unavailable");
  const reader = storage.data.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (offset !== size || bytesToHex(sha256(bytes)) !== digest)
    throw Error("Integrity check failed");
  return bytes;
}

export async function search(client: Client, userId: string, input: Request, signal: AbortSignal) {
  const { firmId, matterId, prompt, generate } = input;
  if (
    !userId ||
    active.has(userId) ||
    active.size >= 3 ||
    process.env["LEGALOS_AI_TEST_FIRM"] !== firmId
  )
    throw Error("Unavailable");
  active.add(userId);
  try {
    const token = process.env["LEGALOS_LOCAL_AI_TOKEN"];
    const local = token ? localAI(token, signal) : null;
    let remainingOCR = 4;
    let incompleteOCR = false;
    const remote = local ? null : configuredGateway();
    const providerName = local ? "extractive" : (remote?.id ?? null);
    const query = conversationalQuery(prompt, input.previousQuestions);
    if (generate && !providerName) throw Error("Disabled");
    const matter = await client
      .from("matters")
      .select("id,title,reference,status,court")
      .eq("firm_id", firmId)
      .eq("id", matterId)
      .abortSignal(signal)
      .single();
    if (matter.error || !matter.data) throw Error("Unavailable");
    const hosted = !local && process.env["LEGALOS_HOSTED_INDEX"] === "1";
    const coverage = hosted ? await coverageForMatter(client, firmId, matterId, signal) : null;
    if (coverage?.gaps) incompleteOCR = true;
    const review = hosted
      ? await caseSearch(prompt, query.retrieval, input.previousQuestions ?? [], (term) =>
          coverage?.ready
            ? indexedSearch(
                client,
                firmId,
                matterId,
                term,
                signal,
                /^page [0-9]+$/.test(term) ? query.retrieval : undefined,
              )
            : Promise.resolve([]),
        )
      : null;
    const indexed = review?.passages ?? [];
    const useIndex = indexed.length > 0 || !!review?.targeted;
    const missingPages = !!review?.missing.length || !!review?.overflow || !!review?.unresolved;
    const docs = await client
      .from("documents")
      .select("id,name,current_version_id")
      .eq("firm_id", firmId)
      .eq("matter_id", matterId)
      .neq("status", "archived")
      .not("current_version_id", "is", null)
      .order("updated_at", { ascending: false })
      .order("id")
      .limit(13)
      .abortSignal(signal);
    if (docs.error) throw Error("Unavailable");
    const scope = useIndex ? [] : docs.data.slice(0, 12);
    const ids = useIndex
      ? [
          ...new Set(
            indexed.flatMap((p) =>
              p.source.documentVersionId ? [p.source.documentVersionId] : [],
            ),
          ),
        ]
      : scope.map((d) => d.current_version_id!);
    async function check(phase: "read" | "gateway" | "return", versions: string[]) {
      signal.throwIfAborted();
      const audit = await client
        .rpc("record_matter_ai_access", {
          _firm: firmId,
          _matter: matterId,
          _versions: versions,
          _phase: phase,
        })
        .abortSignal(signal);
      if (audit.error || !audit.data) throw Error("Unavailable");
    }
    await check("read", ids);
    const files: { file: SourceFile; lines: string[] }[] = [];
    let budget = 3 * fileLimit;
    if (ids.length) {
      const versions = await client
        .from("document_versions")
        .select(
          "id,document_id,original_filename,storage_path,file_size,content_sha256,version_number",
        )
        .eq("firm_id", firmId)
        .eq("status", "available")
        .is("storage_cleaned_at", null)
        .in("id", ids)
        .abortSignal(signal);
      if (versions.error) throw Error("Unavailable");
      for (const doc of scope) {
        const v = versions.data.find(
          (x) => x.id === doc.current_version_id && x.document_id === doc.id,
        );
        if (
          !v ||
          !v.file_size ||
          v.file_size < 1 ||
          v.file_size > Math.min(fileLimit, budget) ||
          !v.content_sha256 ||
          (!/[.](txt|csv|docx|pdf)$/i.test(v.original_filename) &&
            !(local && /[.](png|jpe?g)$/i.test(v.original_filename)))
        )
          continue;
        if (
          !v.storage_path.startsWith(firmId + "/" + doc.id + "/") ||
          v.storage_path.split("/").some((s) => !s || s === "." || s === ".." || /[\\?#%]/.test(s))
        )
          throw Error("Invalid path");
        budget -= v.file_size;
        const bytes = await read(client, v.storage_path, v.file_size, v.content_sha256, signal);
        try {
          const pdf = /[.]pdf$/i.test(v.original_filename);
          const image = /[.](png|jpe?g)$/i.test(v.original_filename);
          const lines = pdf
            ? await pdfPages(local ? bytes.slice() : bytes, signal)
            : image
              ? [""]
              : extract(bytes, v.original_filename);
          const ocrPages: number[] = [];
          if (!local && pdf && lines.some((line) => !line.trim())) incompleteOCR = true;
          if (local && (pdf || image)) {
            for (let i = 0; i < lines.length; i++) {
              if (lines[i]!.trim()) continue;
              if (!remainingOCR) {
                incompleteOCR = true;
                break;
              }
              remainingOCR--;
              try {
                lines[i] = await local.ocr(bytes, pdf ? i + 1 : 0);
                if (lines[i]) ocrPages.push(i + 1);
                else incompleteOCR = true;
              } catch {
                signal.throwIfAborted();
                incompleteOCR = true;
              }
            }
          }
          if (
            lines.length > 30000 ||
            lines.some((l) => l.length > 50000) ||
            !lines.some((l) => l.trim())
          )
            continue;
          files.push({
            file: {
              firmId,
              matterId,
              documentId: doc.id,
              versionId: v.id,
              name: doc.name + " · v" + v.version_number,
              filename: v.original_filename,
              ocrPages,
            },
            lines,
          });
        } catch {
          continue;
        }
      }
    }
    const hybrid = local ? await local.rank(firmId + "/" + matterId, files, query.retrieval) : null;
    const passages = useIndex ? indexed : (hybrid?.passages ?? rank(files, query.retrieval));
    // A consistency check only. Access checks still run independently for each request.
    const evidenceId = bytesToHex(
      sha256(
        new TextEncoder().encode(
          JSON.stringify([
            firmId,
            matterId,
            userId,
            prompt,
            input.previousQuestions ?? [],
            providerName,
            remote?.model ?? null,
            remote?.structured ?? false,
            passages,
          ]),
        ),
      ),
    );
    if (generate && input.reviewed !== evidenceId) throw Error("Evidence changed");
    const analysis = analyseSources(passages);
    const { comparisons, timeline, sequenceIssues, singleSource } = analysis;
    const hasOCR = passages.some((p) => p.source.ocr === true);
    const allowInference =
      !missingPages &&
      !hasOCR &&
      !incompleteOCR &&
      !hybrid?.partial &&
      passages.every((p) => !!p.source.documentVersionId) &&
      !analysis.identityIssues.length &&
      !sequenceIssues.length &&
      !comparisons.some((c) => c.conflict);
    if (generate && !allowInference) throw Error("Review the sources first");
    const scopeInfo = evidenceScope(passages);
    const canAssess = scopeInfo.multiple && allowInference && !!remote;
    if (input.assessment && (!generate || !canAssess)) throw Error("Assessment unavailable");
    const aliases = new Map<string, number>();
    for (const { source } of passages)
      if (!aliases.has(source.documentId)) aliases.set(source.documentId, aliases.size + 1);
    let result: MatterAiResult | null = null;
    if (generate) {
      const provider = local ? local.provider(query.retrieval, passages) : remote!.adapter;
      const ask = createMatterAiService({
        resolveAuthorisedContext: async () => ({
          firmId,
          matterId,
          userId,
          authorisedDocumentIds: useIndex
            ? indexed.map((p) => p.source.documentId)
            : scope.map((d) => d.id),
        }),
        retrieveMatterPassages: async () =>
          passages.map((p) => ({
            ...p,
            source: {
              ...p.source,
              documentName: "Document " + aliases.get(p.source.documentId),
              heading: null,
            },
          })),
        provider: {
          id: provider.id,
          generate: async (request) => {
            await check(local ? "read" : "gateway", [
              ...new Set(passages.map((p) => p.source.documentVersionId!)),
            ]);
            await reserveGeneration(client, userId, firmId, matterId, signal);
            return provider.generate(request);
          },
        },
      });
      result = await ask(
        {
          firmId,
          matterId,
          task: input.assessment ? "matter_summary" : "matter_question",
          prompt:
            (input.assessment ? assessmentPrompt(query.prompt) : query.prompt) +
            (review?.focus.length
              ? "\nUse and cite evidence from each requested physical page (" +
                review.focus.join(", ") +
                "). Start with the exact words found on each page and identify the document. For short excerpts report the visible text directly. Distinguish missing context from missing text."
              : ""),
        },
        signal,
      );
      if (result.answer.trim().toLowerCase() === prompt.trim().toLowerCase())
        throw Error("Question echoed without an answer");
    }
    const cited = result?.citations.map((c) => c.source.sourceId) ?? [];
    if (
      result &&
      review?.focus.some(
        (page) =>
          !passages.some((p) => p.source.pageStart === page && cited.includes(p.source.sourceId)),
      )
    )
      throw Error("Insufficient cited pages");
    const answer =
      input.assessment && result
        ? assessedText(result.answer, cited, passages)
        : (result?.answer ?? null);
    await check("return", ids);
    return {
      matter: matter.data,
      passages,
      evidenceId,
      hasOCR,
      metadata: passages.map(describeEvidence).filter((item) => item !== null),
      answer,
      cited,
      canAssess,
      scopeInfo,
      identityIssues: analysis.identityIssues,
      singleSource,
      assessed: !!input.assessment,
      report: passages.length
        ? evidenceReport(
            matter.data.title,
            prompt,
            passages,
            analysis,
            input.assessment ? answer : null,
            (useIndex && coverage
              ? "Hosted index · " +
                coverage.ready +
                " of " +
                coverage.total +
                " ready · " +
                coverage.pending +
                " pending · " +
                coverage.failed +
                " failed or unsupported." +
                (missingPages ? " Requested pages incomplete." : "") +
                (coverage.gaps ? " " + coverage.gaps + " unreadable or blank pages excluded." : "")
              : "On-demand · " + files.length + " of " + scope.length + " recent files searched.") +
              (incompleteOCR || hybrid?.partial || hasOCR ? " Check skipped or OCR pages." : ""),
          )
        : null,
      searched: files.length,
      total: scope.length,
      more: docs.data.length > 12,
      enabled: passages.length > 0 && allowInference && Boolean(providerName),
      providerName,
      structured: remote?.structured ?? false,
      usage: result?.usage ?? null,
      model: remote?.model ?? (local ? "DistilBERT" : null),
      ...reviewWindow(analysis.accounts),
      comparisons,
      sequenceIssues,
      timeline,
      useIndex,
      coverage,
      searchPlan:
        review && useIndex
          ? {
              pages: review.focus,
              missing: review.missing,
              unresolved: review.unresolved,
              overflow: review.overflow,
              passes: review.passes,
              breakdown: review.breakdown,
              candidates: review.candidates,
              documents: review.documents,
              physicalPages: review.physicalPages,
            }
          : null,
      local: !!local,
      indexed: hybrid?.indexed ?? 0,
      hits: hybrid?.hits ?? 0,
      partial: missingPages || !!hybrid?.partial || incompleteOCR,
    };
  } finally {
    active.delete(userId);
  }
}
