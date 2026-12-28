import { z } from "zod";
import { chunks, select } from "./extraction";
import type { AiProviderAdapter, RetrievedMatterPassage } from "./contracts";

export function localAI(token: string, signal: AbortSignal) {
  if (token.length < 32) throw Error("Invalid worker configuration");
  async function post(path: string, data: unknown) {
    const res = await fetch("http://127.0.0.1:8765/" + path, {
      method: "POST",
      redirect: "error",
      signal,
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw Error("Local processing unavailable");
    return res.json();
  }
  return {
    async ocr(bytes: Uint8Array, page: number) {
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192)
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return z
        .object({ text: z.string().max(50000) })
        .parse(await post("ocr", { bytes: btoa(binary), page })).text;
    },
    async rank(scope: string, files: Parameters<typeof chunks>[0], question: string) {
      const all = chunks(files, question);
      const items = all
        .slice(0, 128)
        .map(({ passage: p }) => ({ id: p.source.chunkId, text: p.content }));
      const { scores, hits } = z
        .object({
          scores: z.array(z.number().min(-1.01).max(1.01)).length(items.length),
          hits: z.number().int().nonnegative().max(items.length),
        })
        .parse(await post("rank", { scope, question, items }));
      scores.forEach((score, i) => {
        if (score >= 0.38) all[i]!.score += score * 2;
      });
      return {
        passages: select(all),
        indexed: items.length,
        hits,
        partial: items.length < all.length,
      };
    },
    provider(question: string, passages: RetrievedMatterPassage[]): AiProviderAdapter {
      return {
        id: "local",
        async generate() {
          const { index, span } = z
            .object({
              index: z.number().int().nonnegative(),
              span: z.string().trim().min(1).max(900),
            })
            .parse(await post("answer", { question, passages: passages.map((p) => p.content) }));
          const match = passages[index];
          if (!match || !match.content.includes(span)) throw Error("Unsupported answer");
          return {
            model: "distilbert-base-cased-distilled-squad",
            text: "Suggested excerpt · “" + span + "”",
            citedSourceIds: [match.source.sourceId],
          };
        },
      };
    },
  };
}
