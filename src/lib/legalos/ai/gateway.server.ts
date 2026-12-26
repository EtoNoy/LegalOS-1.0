import { findingFormat, verifyFindings } from "./grounding";
import { z } from "zod";
import type { AiProviderAdapter } from "./contracts";

const reply = z.object({
  text: z.string().trim().min(1).max(6000),
  citedSourceIds: z.array(z.string().max(10)).min(1).max(8),
});
const endpoints = {
  lovable: "https://ai.gateway.lovable.dev/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  loopback: "http://127.0.0.1:8766/v1/chat/completions",
} as const;

// Deployment configuration alone selects the destination. Never fall back to
// another provider when a key is absent or a request fails.
export function configuredGateway() {
  const id = process.env["LEGALOS_AI_PROVIDER"] ?? "lovable";
  if (id !== "lovable" && id !== "openai" && id !== "loopback") return null;
  const key =
    process.env[
      id === "openai"
        ? "OPENAI_API_KEY"
        : id === "loopback"
          ? "LEGALOS_CHAT_TOKEN"
          : "LOVABLE_API_KEY"
    ]?.trim();
  const model = process.env["LEGALOS_AI_APPROVED_MODEL"]?.trim();
  if (!key || !model || !/^[a-zA-Z0-9._:/-]{1,120}$/.test(model)) return null;
  if (id === "loopback" && key.length < 32) return null;
  const structured =
    id === "openai" || (id === "lovable" && process.env["LEGALOS_AI_STRUCTURED"] === "1");
  return { id, model, structured, adapter: gateway(key, model, id, structured) };
}

async function readJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("Empty response");
  const decoder = new TextDecoder();
  let length = 0,
    text = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 65536) throw Error("Oversized response");
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export function gateway(
  key: string,
  model: string,
  id: keyof typeof endpoints = "lovable",
  structured = id === "openai",
): AiProviderAdapter {
  return {
    id,
    async generate({ systemInstruction, prompt, signal, evidence = [] }) {
      if (prompt.length > 32000) throw Error("Prompt too large");
      const instructions = structured
        ? systemInstruction.replace(/When relying on a passage, cite.*$/, "") +
          " Return JSON findings. For each give one short statement without source IDs, kind record, inference or check, one sourceId, and an exact continuous quote of 8–400 characters from that source body. Use 1–8 findings. For unsupported questions explain the limitation as a check with the closest relevant excerpt. Copy numbers, amounts, dates and times exactly from that quote. Never invent a quote."
        : systemInstruction +
          " Identify conflicting accounts and separate inference from evidence. Return only JSON with text (string) and citedSourceIds (array of source IDs supporting the response).";
      const response = await fetch(endpoints[id], {
        method: "POST",
        signal: AbortSignal.any([AbortSignal.timeout(75000), ...(signal ? [signal] : [])]),
        redirect: "error",
        cache: "no-store",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          ...(id === "openai"
            ? { store: false, max_completion_tokens: 1600 }
            : { max_tokens: 1600 }),
          response_format: structured ? findingFormat(evidence) : { type: "json_object" },
          messages: [
            {
              role: "system",
              content: instructions,
            },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (!response.ok) throw Error("Gateway unavailable");
      const body = z
        .object({
          choices: z
            .array(
              z.object({
                finish_reason: z.literal("stop").optional(),
                message: z.object({ refusal: z.null().optional(), content: z.string().max(16000) }),
              }),
            )
            .min(1),
          usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
        })
        .parse(await readJson(response));
      const raw = JSON.parse(body.choices[0]!.message.content);
      const answer = structured ? verifyFindings(raw, evidence) : reply.parse(raw);
      const inline = answer.text.match(/\bS\d+\b/g) ?? [];
      if (!structured && inline.some((source) => !answer.citedSourceIds.includes(source)))
        throw Error("Unlisted citation");
      return {
        ...answer,
        model,
        ...(body.usage
          ? { inputTokens: body.usage.prompt_tokens, outputTokens: body.usage.completion_tokens }
          : {}),
      };
    },
  };
}

// Per-process burst guard in addition to the existing in-flight user lock.
// Keep only actor identifiers and expiry times, never prompt data.
const windows = new Map<string, { until: number; count: number }>();
export function takeGenerationSlot(actor: string, now = Date.now()) {
  for (const [id, window] of windows) if (window.until <= now) windows.delete(id);
  const bucket = windows.get(actor) ?? { count: 0, until: now + 60_000 };
  if (bucket.count >= 10 || (!bucket.count && windows.size >= 1000)) throw Error("Rate limited");
  bucket.count++;
  windows.set(actor, bucket);
}
