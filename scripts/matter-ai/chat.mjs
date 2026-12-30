// Optional private synthetic test worker. Install the runtime alongside this file
// outside the application tree. No chat state or request bodies are logged.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { getLlama, LlamaChatSession } from "node-llama-cpp";

const name = "qwen2.5-1.5b-instruct-q4_k_m";
const token = process.env.LEGALOS_CHAT_TOKEN;
if (!token || token.length < 32) throw Error("Set a private chat token");
const path = process.argv[2];
const hash = createHash("sha256");
for await (const chunk of createReadStream(path)) hash.update(chunk);
if (hash.digest("hex") !== "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e")
  throw Error("Unexpected model revision");
const llama = await getLlama({ gpu: false, build: "never" });
const model = await llama.loadModel({ modelPath: path });
const grammar = await llama.createGrammarForJsonSchema({
  type: "object",
  properties: {
    text: { type: "string" },
    citedSourceIds: {
      type: "array",
      minItems: 1,
      maxItems: 8,
      items: { enum: Array.from({ length: 12 }, (_, i) => "S" + (i + 1)) },
    },
  },
});
const findingGrammar = await llama.createGrammarForJsonSchema({
  type: "object",
  properties: {
    findings: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: {
        type: "object",
        properties: {
          kind: { enum: ["record", "check", "inference"] },
          sourceId: { enum: Array.from({ length: 12 }, (_, i) => "S" + (i + 1)) },
          quote: { type: "string" },
          statement: { type: "string" },
        },
      },
    },
  },
});
const draftGrammar = await llama.createGrammarForJsonSchema({
  type: "object",
  properties: { text: { type: "string" } },
});
let busy = false;
createServer(async (req, res) => {
  if (
    req.method !== "POST" ||
    req.url !== "/v1/chat/completions" ||
    req.headers.authorization !== "Bearer " + token ||
    req.headers.origin
  ) {
    return res.writeHead(403).end();
  }
  if (busy) return res.writeHead(503).end();
  busy = true;
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  let context;
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 24000) throw Error();
    }
    const data = JSON.parse(body);
    const [system, user] = data.messages;
    const structured =
      data.response_format?.type === "json_schema" &&
      data.response_format.json_schema?.name === "matter_findings";
    const drafting = system.content.startsWith("You assist an Australian solicitor.");
    if (data.model !== name || system.role !== "system" || user.role !== "user") throw Error();
    const size = model.tokenize(system.content).length + model.tokenize(user.content).length;
    if (size > 7200) throw Error();
    // A fresh context prevents sharing KV cache or history across matters.
    context = await model.createContext({ contextSize: 8192, threads: 2 });
    const chat = new LlamaChatSession({
      contextSequence: context.getSequence(),
      systemPrompt: structured
        ? system.content +
          " Copy a short exact quote from the content of each relevant source. Use short statements. Never put source IDs into statements."
        : drafting
          ? system.content
          : system.content +
            " Write at most three short sentences. Use source identifiers such as S1.",
    });
    const { responseText: content, stopReason } = await chat.promptWithMeta(user.content, {
      grammar: structured ? findingGrammar : drafting ? draftGrammar : grammar,
      temperature: 0,
      maxTokens: structured ? 480 : 320,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(70000)]),
    });
    if (stopReason === "maxTokens" || stopReason === "abort") throw Error();
    await context.dispose();
    context = undefined;
    res
      .writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" })
      .end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content } }] }));
  } catch {
    if (!res.destroyed) res.writeHead(422).end();
  } finally {
    await context?.dispose();
    busy = false;
  }
}).listen(8766, "127.0.0.1", () => console.log("Local synthetic chat ready"));
