import { z } from "zod";
import type { AiProviderAdapter } from "./contracts";

const reply = z.object({
  text: z.string().trim().min(1).max(6000),
  citedSourceIds: z.array(z.string().max(10)).min(1).max(8),
});
export function gateway(key: string, model: string): AiProviderAdapter {
  return {
    id: "lovable",
    async generate({ systemInstruction, prompt, signal }) {
      const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        signal: signal ?? null,
        redirect: "error",
        cache: "no-store",
        headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          max_tokens: 1600,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                systemInstruction +
                " Identify conflicting accounts and separate inference from evidence. Return only JSON with text (string) and citedSourceIds (array of source IDs supporting the response).",
            },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (!response.ok) throw Error("Gateway unavailable");
      const body = z
        .object({
          choices: z
            .array(z.object({ message: z.object({ content: z.string().max(16000) }) }))
            .min(1),
          usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
        })
        .parse(await response.json());
      const answer = reply.parse(JSON.parse(body.choices[0]!.message.content));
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
