import type { DraftBody } from "@/lib/legalos/drafts";
export const starters = [
  ["Blank document"],
  [
    "Letter of advice",
    "[Date]",
    "Dear [client],",
    "#Re: [matter]",
    "[Summarise the advice sought.]",
    "#Our advice",
    "[Explain options, risks and qualifications.]",
    "#Next steps",
    "[Confirm actions and deadlines.]",
    "Yours sincerely,",
    "[Solicitor]",
  ],
  [
    "Letter of demand",
    "[Date]",
    "[Recipient and address]",
    "Dear [recipient],",
    "#Re: [subject]",
    "[State who you represent and the basis of the demand.]",
    "#Action requested",
    "[Specify the remedy and response date.]",
    "Yours faithfully,",
    "[Solicitor]",
  ],
  [
    "File note",
    "#File note",
    "Matter: [reference]",
    "Date and time: [date]",
    "Attendees: [names]",
    "#Instructions",
    "[Record instructions and relevant circumstances.]",
    "#Action items",
    "[Assign follow-up and due dates.]",
  ],
  [
    "Submissions",
    "[Court and registry]",
    "[Parties and case number]",
    "#Written submissions",
    "#Orders sought",
    "[Set out each order.]",
    "#Relevant facts",
    "[Identify evidence and pinpoint references.]",
    "#Argument",
    "[Address each issue and verified authority.]",
  ],
  [
    "Affidavit",
    "[Court, registry and file number]",
    "#Affidavit of [deponent]",
    "[Identify the deponent and their capacity.]",
    "#Evidence",
    "[Set out numbered facts in the deponent’s own words.]",
    "[Check the applicable court form and witnessing requirements.]",
  ],
] as const;
export function startDocument(index: number) {
  const [name, ...lines] = starters[index] ?? starters[0];
  const body: DraftBody = {
    type: "doc",
    content: lines.length
      ? lines.map((t) =>
          t.startsWith("#")
            ? {
                type: "heading",
                attrs: { level: 2 },
                content: [{ type: "text", text: t.slice(1) }],
              }
            : { type: "paragraph", content: [{ type: "text", text: t }] },
        )
      : [{ type: "paragraph" }],
  };
  return { title: index ? name : "Untitled draft", revision: 0, id: crypto.randomUUID(), body };
}
