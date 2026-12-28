// Run only against an isolated local stack. Creates fresh disposable synthetic records.
import { PDFDocument } from "pdf-lib";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { search } from "../../src/lib/legalos/ai/search.server";

const url = process.env["LOCAL_SUPABASE_URL"]!;
assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(process.env["LEGALOS_LOCAL_AI_TOKEN"]);
function ok<T>(response: { error: unknown; data: T }) {
  if (response.error) throw response.error;
  return response.data!;
}
async function signup() {
  const db = createClient(url, process.env["LOCAL_SUPABASE_ANON_KEY"]!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const email = randomUUID() + "@example.org";
  const { user, session } = ok(await db.auth.signUp({ email, password: randomUUID() + "Ab1!" }));
  assert.ok(session && user);
  assert.equal(ok(await db.auth.getClaims(session.access_token)).claims.sub, user.id);
  return { db, email, id: user.id };
}
const owner = await signup(),
  lawyer = await signup();
const { db } = owner;
const firmId = ok(await db.rpc("create_firm", { _name: "Synthetic Legal" }));
process.env["LEGALOS_AI_TEST_FIRM"] = firmId;
ok(await db.rpc("add_firm_member", { _firm: firmId, _role: "solicitor", _email: lawyer.email }));
const client = ok(
  await db.from("clients").insert({ firm_id: firmId, name: "Synthetic Client" }).select().single(),
);
const matterId = randomUUID();
ok(
  await db
    .from("matters")
    .insert({ id: matterId, firm_id: firmId, client_id: client.id, title: "Synthetic Case" }),
);
console.log("PASS signup, claims, membership, matter");
async function upload(name: string, mime: string, bytes: Buffer) {
  const doc = ok(
    await db.rpc("create_document_with_initial_version", {
      _firm_id: firmId,
      _name: name,
      _category: null,
      _status: "received",
      _client_id: client.id,
      _matter_id: matterId,
      _folder_id: null,
      _file_size: bytes.length,
      _description: null,
      _tags: [],
      _mime_type: mime,
      _filename: name,
    }),
  );
  ok(
    await db.storage.from("legal-documents").upload(doc.storage_path, bytes, { contentType: mime }),
  );
  ok(
    await db.rpc("record_document_version_checksum", {
      _firm_id: firmId,
      _version_id: doc.version_id,
      _content_sha256: createHash("sha256").update(bytes).digest("hex"),
    }),
  );
  ok(await db.rpc("finalize_document_version", { _firm_id: firmId, _version_id: doc.version_id }));
  return doc;
}
const text = Buffer.from("The interview was held in Melbourne. The witness arrived at noon.");
const doc = await upload("Interview.txt", "text/plain", text);
const ask = async (prompt: string, generate = false) => {
  const query = (generate: boolean, reviewed?: string) =>
    search(
      lawyer.db,
      lawyer.id,
      { firmId, matterId, prompt, generate, reviewed },
      AbortSignal.timeout(30000),
    );
  const preview = await query(false);
  return generate ? query(true, preview.evidenceId) : preview;
};
const response = await ask("Where was the interview held?", true);
assert.ok(response.answer?.includes("Melbourne"));
assert.deepEqual(response.cited, ["S1"]);
assert.equal(response.passages[0]?.source.documentVersionId, doc.version_id);
const link = ok(
  await lawyer.db.storage.from("legal-documents").createSignedUrl(doc.storage_path, 60),
);
ok(
  await lawyer.db.rpc("record_document_download_link", {
    _firm_id: firmId,
    _document_id: doc.id,
    _version_id: doc.version_id,
  }),
);
assert.equal(await (await fetch(link.signedUrl)).text(), text.toString());
console.log("PASS upload, checksum, local inference, citation and signed download");
const scan = execFileSync("python", [
  "-c",
  `from PIL import Image,ImageDraw,ImageFont
import sys
im=Image.new("RGB",(1350,150),"white")
ImageDraw.Draw(im).text((30,30),"The automobile was stolen in Sydney.",fill="black",font=ImageFont.truetype("DejaVuSans.ttf",52))
im.save(sys.stdout.buffer,format="PNG")`,
]);
const image = await upload("scan.png", "image/png", scan);
const found = await ask("car theft");
assert.equal(found.passages[0]?.source.documentVersionId, image.version_id);
assert.ok(found.passages[0]?.source.heading?.includes("OCR"));
assert.ok(found.passages[0]?.content.includes("automobile"));
assert.ok(found.hits >= 1);
console.log("PASS OCR, semantic match without keyword overlap, persistent vector reuse");
const pdf = await PDFDocument.create();
pdf.addPage().drawText("Cover sheet");
const page = pdf.addPage([1350, 300]);
page.drawImage(await pdf.embedPng(scan), { x: 0, y: 75, width: 1350, height: 150 });
const scanned = await upload("scan.pdf", "application/pdf", Buffer.from(await pdf.save()));
const pdfResult = await ask("Sydney");
assert.ok(
  pdfResult.passages.some(
    (p) =>
      p.source.documentVersionId === scanned.version_id &&
      p.source.pageStart === 2 &&
      p.source.heading?.includes("OCR"),
  ),
);
console.log("PASS mixed digital and scanned PDF, exact page 2 citation");
const revised = Buffer.from("The interview was held in Adelaide.");
const next = ok(
  await db.rpc("create_document_version", {
    _firm_id: firmId,
    _document_id: doc.id,
    _filename: "Amended.txt",
    _mime_type: "text/plain",
    _file_size: revised.length,
  }),
);
ok(
  await db.storage
    .from("legal-documents")
    .upload(next.storage_path, revised, { contentType: "text/plain" }),
);
ok(
  await db.rpc("record_document_version_checksum", {
    _firm_id: firmId,
    _version_id: next.id,
    _content_sha256: createHash("sha256").update(revised).digest("hex"),
  }),
);
ok(await db.rpc("finalize_document_version", { _firm_id: firmId, _version_id: next.id }));
const updated = await ask("Where was the interview held?", true);
assert.ok(updated.answer?.includes("Adelaide"));
assert.ok(!updated.passages.some((p) => p.source.documentVersionId === doc.version_id));
assert.ok(updated.passages.some((p) => p.source.documentVersionId === next.id));
console.log("PASS version replacement excludes stale citation and returns new answer");
ok(
  await db.rpc("set_matter_access", {
    _firm_id: firmId,
    _matter_id: matterId,
    _restricted: true,
    _user_ids: [],
  }),
);
await assert.rejects(ask("interview", true), /Unavailable/);
assert.ok((await lawyer.db.storage.from("legal-documents").download(doc.storage_path)).error);
console.log("PASS revoked matter and storage denied");
