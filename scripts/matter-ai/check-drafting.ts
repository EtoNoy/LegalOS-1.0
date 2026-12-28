// Synthetic prompts only. Never use this smoke check with external providers.
import { configuredGateway, draftCompletion } from "../../src/lib/legalos/ai/gateway.server";
const config = configuredGateway();
if (config?.id !== "loopback") throw Error("Private worker required");
for (const task of [
  {
    task: "generate",
    instruction: "Write a short letter to Casey asking for the receipt. Sign it Legal Team.",
    before: "",
    selection: "",
    after: "",
  },
  {
    task: "rewrite",
    instruction: "Make this more courteous. Preserve the date.",
    before: "Dear Casey, ",
    selection: "Send the receipt by 12 May 2026.",
    after: " Thank you.",
  },
]) {
  const text = await draftCompletion(
    config.id + " · " + config.model,
    JSON.stringify(task),
    new AbortController().signal,
  );
  console.log(task.task, text);
  if (
    /purchase|store|thank you for sending/i.test(text) ||
    !/receipt/i.test(text) ||
    (task.task === "rewrite" && !text.includes("12 May 2026"))
  )
    throw Error("Review synthetic output");
}
const grounded = await draftCompletion(
  config.id + " · " + config.model,
  JSON.stringify({
    task: "generate",
    facts: ["Witness · Kelly Jones"],
    instruction: "Write one sentence identifying the witness from the supplied facts.",
    before: "",
    selection: "",
    after: "",
  }),
  new AbortController().signal,
);
console.log("Selected evidence", grounded);
if (!grounded.includes("Kelly Jones")) throw Error("Selected witness missing");
