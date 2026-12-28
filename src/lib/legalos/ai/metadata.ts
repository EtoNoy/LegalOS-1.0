import type { RetrievedMatterPassage } from "./contracts";

// Only describe evidence the user can see. Never change the Document Centre record.
export function describeEvidence({ source, content }: RetrievedMatterPassage) {
  if (!source.documentVersionId) return null;
  const fields: { label: string; value: string; quote: string }[] = [];
  const add = (label: string, value: string, quote: string) => {
    if (fields.length < 10 && !fields.some((f) => f.label === label && f.value === value))
      fields.push({ label, value, quote });
  };
  const headings = content.matchAll(
    /^[ \t]*(?:synthetic[ \t]+)?(witness statement|statement of claim|affidavit|statutory declaration|attendance note|file note|court order|notice of hearing|tax invoice|invoice|medical report|police report|contract of sale|letter of demand)\b(?=[ \t]*(?:$|[:#–—-]|of\b|no\.|number\b|[a-z]{0,5}[-/]?\d|reference:|date:|case:))/gim,
  );
  for (const h of headings) add("Possible type", h[1]!.toLowerCase(), h[0].trim());
  for (const m of content.matchAll(
    /\b(reference|case (?:number|no\.?)|file (?:number|no\.?)|invoice (?:number|no\.?)|claim (?:number|no\.?))\s*[:#]\s*([a-z0-9][a-z0-9./_-]{0,39})(?=\s|$|[,;])/gi,
  )) {
    const value = m[2]!.replace(/\.$/, "");
    if (/\d/.test(value)) add(m[1]!.toLowerCase(), value, m[0]);
  }
  for (const m of content.matchAll(
    /\b(date|dated|date issued|invoice date|hearing date|due date)\s*:\s*(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/gi,
  ))
    add(m[1]!.toLowerCase(), m[2]!, m[0]);
  for (const m of content.matchAll(
    /\b(?:Supreme|District|Local|Magistrates|County) Court of (?:New South Wales|Victoria|Queensland|Western Australia|South Australia|Tasmania|the Northern Territory|the Australian Capital Territory)\b|\bFederal (?:Circuit and Family )?Court of Australia\b/gi,
  ))
    add("Court mentioned", m[0], m[0]);
  return fields.length ? { sourceId: source.sourceId, fields } : null;
}
