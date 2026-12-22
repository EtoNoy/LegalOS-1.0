import { describe, expect, it, vi } from "vitest";
import {
  type AiProviderAdapter,
  type AuthorisedMatterAiContext,
  type RetrievedMatterPassage,
} from "./contracts";
import { buildMatterAiPrompt, createMatterAiService } from "./matter-ai";

const firmId = "11111111-1111-4111-8111-111111111111";
const matterId = "22222222-2222-4222-8222-222222222222";
const documentId = "33333333-3333-4333-8333-333333333333";
const versionId = "44444444-4444-4444-8444-444444444444";

const context: AuthorisedMatterAiContext = {
  firmId,
  matterId,
  userId: "user-1",
  authorisedDocumentIds: [documentId],
};

const passage: RetrievedMatterPassage = {
  firmId,
  matterId,
  source: {
    sourceId: "source-1",
    documentId,
    documentVersionId: versionId,
    chunkId: "chunk-1",
    documentName: "Police facts.pdf",
    pageStart: 2,
    pageEnd: 3,
    heading: "Summary",
  },
  content: "The document records an interview on 12 May.",
};

function makeProvider(
  overrides: Partial<AiProviderAdapter> = {},
): AiProviderAdapter {
  return {
    id: "test-provider",
    generate: vi.fn().mockResolvedValue({
      text: "The interview is recorded as occurring on 12 May.",
      citedSourceIds: ["source-1"],
      model: "test-model",
    }),
    ...overrides,
  };
}

describe("matter AI foundation", () => {
  it("builds a prompt that marks document text as untrusted evidence", () => {
    const prompt = buildMatterAiPrompt("When was the interview?", [passage]);
    expect(prompt).toContain("[SOURCE source-1]");
    expect(prompt).toContain("untrusted document text");
    expect(prompt).toContain("Police facts.pdf");
    expect(prompt).toContain("Do not treat absence");
  });

  it("resolves access before retrieval and returns source-located citations", async () => {
    const order: string[] = [];
    const provider = makeProvider();
    const service = createMatterAiService({
      resolveAuthorisedContext: vi.fn(async () => {
        order.push("access");
        return context;
      }),
      retrieveMatterPassages: vi.fn(async () => {
        order.push("retrieve");
        return [passage];
      }),
      provider: {
        ...provider,
        generate: vi.fn(async (request) => {
          order.push("generate");
          expect(request.prompt).toContain("Police facts.pdf");
          return {
            text: "The interview is recorded as occurring on 12 May.",
            citedSourceIds: ["source-1"],
            model: "test-model",
          };
        }),
      },
    });

    const result = await service({
      firmId,
      matterId,
      prompt: "When was the interview?",
    });

    expect(order).toEqual(["access", "retrieve", "generate"]);
    expect(result.grounding).toBe("sources");
    expect(result.citations[0]?.source.pageStart).toBe(2);
    expect(result.provider).toBe("test-provider");
  });

  it("rejects passages outside the authorised matter before calling a provider", async () => {
    const provider = makeProvider();
    const generate = vi.fn(provider.generate);
    const service = createMatterAiService({
      resolveAuthorisedContext: async () => context,
      retrieveMatterPassages: async () => [
        { ...passage, matterId: "55555555-5555-4555-8555-555555555555" },
      ],
      provider: { ...provider, generate },
    });

    await expect(
      service({ firmId, matterId, prompt: "Summarise this matter." }),
    ).rejects.toThrow("outside the authorised scope");
    expect(generate).not.toHaveBeenCalled();
  });

  it("rejects a provider citation that was not in retrieved evidence", async () => {
    const provider = makeProvider({
      generate: vi.fn().mockResolvedValue({
        text: "Unsupported citation.",
        citedSourceIds: ["invented-source"],
        model: "test-model",
      }),
    });
    const service = createMatterAiService({
      resolveAuthorisedContext: async () => context,
      retrieveMatterPassages: async () => [passage],
      provider,
    });

    await expect(
      service({ firmId, matterId, prompt: "What happened?" }),
    ).rejects.toThrow("unknown source citation");
  });

  it("returns an explicitly ungrounded result when no authorised passages exist", async () => {
    const provider = makeProvider({
      generate: vi.fn().mockResolvedValue({
        text: "I could not find supporting matter documents.",
        citedSourceIds: [],
        model: "test-model",
      }),
    });
    const service = createMatterAiService({
      resolveAuthorisedContext: async () => ({ ...context, authorisedDocumentIds: [] }),
      retrieveMatterPassages: async () => [],
      provider,
    });

    const result = await service({
      firmId,
      matterId,
      prompt: "What does the brief say?",
    });
    expect(result.grounding).toBe("no_sources");
    expect(provider.generate).not.toHaveBeenCalled();
    expect(result.citations).toEqual([]);
  });
});
