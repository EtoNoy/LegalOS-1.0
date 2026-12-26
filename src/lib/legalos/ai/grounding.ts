import { z } from "zod";

export type EvidenceText = { id: string; content: string };

const finding = z.strictObject({
  kind: z.enum(["record", "inference", "check"]),
  statement: z.string().trim().min(1).max(650),
  sourceId: z.string().regex(/^S[1-8]$/),
  quote: z.string().trim().min(8).max(400),
});
const response = z.strictObject({ findings: z.array(finding).min(1).max(8) });
const normalize = (s: string) => s.normalize("NFC").replace(/\s+/gu, " ").trim();

// Provider schema constrains syntax. Always validate the returned JSON and
// exact excerpt locally, including when a provider ignores the schema.
export function findingFormat(evidence: EvidenceText[]) {
  if (!evidence.length) throw Error("Missing evidence");
  return {
    type: "json_schema",
    json_schema: {
      name: "matter_findings",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["findings"],
        properties: {
          findings: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["kind", "statement", "sourceId", "quote"],
              properties: {
                kind: { type: "string", enum: finding.shape.kind.options },
                statement: { type: "string" },
                sourceId: { type: "string", enum: evidence.map((e) => e.id) },
                quote: { type: "string" },
              },
            },
          },
        },
      },
    },
  };
}

export function verifyFindings(raw: unknown, evidence: EvidenceText[]) {
  const { findings } = response.parse(raw);
  const labels = { record: "Recorded account", inference: "Possible inference", check: "Check" };
  const seen = new Set<string>();
  const paragraphs = findings.map(({ kind, statement, sourceId, quote }) => {
    const source = evidence.find((e) => e.id === sourceId);
    const exact = normalize(quote);
    if (!source || exact.length < 8 || !normalize(source.content).includes(exact))
      throw Error("Unmatched quotation");
    if (/\bS\d+\b/i.test(statement) || /[\r\n]/.test(statement))
      throw Error("Unexpected attribution");
    const key = sourceId + " " + normalize(statement);
    if (seen.has(key)) throw Error("Duplicate finding");
    seen.add(key);
    return labels[kind] + " [" + sourceId + "] — " + statement + "\n“" + exact + "”";
  });
  const text = paragraphs.join("\n\n");
  if (text.length > 5500) throw Error("Response too long");
  return { text, citedSourceIds: [...new Set(findings.map((f) => f.sourceId))] };
}
