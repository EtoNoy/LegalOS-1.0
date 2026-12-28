import { z } from "zod";

/**
 * Provider-neutral contracts for LegalOS Intelligence.
 *
 * These contracts contain no provider SDKs, secrets, browser APIs or database
 * clients. Concrete adapters and server-side context assembly live at the
 * application boundary.
 */
export const matterAiTaskSchema = z.enum([
  "matter_question",
  "matter_summary",
  "chronology",
  "draft",
]);

export const matterAiRequestSchema = z.strictObject({
  firmId: z.uuid(),
  matterId: z.uuid(),
  task: matterAiTaskSchema.default("matter_question"),
  prompt: z.string().trim().min(1).max(12_000),
});

export type MatterAiRequest = z.input<typeof matterAiRequestSchema>;
export type ParsedMatterAiRequest = z.output<typeof matterAiRequestSchema>;
export type MatterAiTask = z.infer<typeof matterAiTaskSchema>;

export const aiSourceReferenceSchema = z
  .strictObject({
    sourceId: z.string().min(1).max(100),
    documentId: z.uuid(),
    documentVersionId: z.uuid().nullable(),
    chunkId: z.string().min(1).max(160),
    documentName: z.string().min(1).max(500),
    pageStart: z.number().int().positive().nullable(),
    pageEnd: z.number().int().positive().nullable(),
    heading: z.string().max(500).nullable(),
    ocr: z.boolean().optional(),
  })
  .refine(
    (source) =>
      source.pageStart === null || source.pageEnd === null || source.pageEnd >= source.pageStart,
    { message: "Source page range is invalid." },
  );

export type AiSourceReference = z.infer<typeof aiSourceReferenceSchema>;

export const openingSchema = z.strictObject({
  kind: z.string().min(1).max(80).nullable(),
  reference: z.string().min(1).max(40).nullable(),
  page: z.number().int().positive().max(8000).nullable(),
  ocr: z.boolean(),
});
export type RetrievedMatterPassage = {
  opening?: z.infer<typeof openingSchema>;
  firmId: string;
  matterId: string;
  source: AiSourceReference;
  content: string;
};

export type AuthorisedMatterAiContext = {
  /** Created by the server after membership and ethical-wall checks. */
  firmId: string;
  matterId: string;
  userId: string;
  /** Document IDs the caller may retrieve in this matter at request time. */
  authorisedDocumentIds: readonly string[];
};

export type AiProviderId = string;

export type AiGenerationRequest = {
  evidence?: { id: string; content: string }[];
  task: MatterAiTask;
  systemInstruction: string;
  prompt: string;
  signal?: AbortSignal;
};

export type AiGenerationResult = {
  text: string;
  citedSourceIds: string[];
  model: string;
  inputTokens?: number;
  outputTokens?: number;
};

export interface AiProviderAdapter {
  readonly id: AiProviderId;
  generate(request: AiGenerationRequest): Promise<AiGenerationResult>;
}

export type MatterAiCitation = {
  source: AiSourceReference;
};

export type MatterAiResult = {
  answer: string;
  citations: MatterAiCitation[];
  grounding: "sources" | "no_sources";
  provider: AiProviderId;
  model: string;
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
  };
};

export interface MatterAiDependencies {
  /** Must verify active firm membership and matter ethical-wall access. */
  resolveAuthorisedContext(request: ParsedMatterAiRequest): Promise<AuthorisedMatterAiContext>;
  /** Must query only the document index for the authorised matter. */
  retrieveMatterPassages(
    context: AuthorisedMatterAiContext,
    query: string,
    limit: number,
  ): Promise<RetrievedMatterPassage[]>;
  provider: AiProviderAdapter;
}
