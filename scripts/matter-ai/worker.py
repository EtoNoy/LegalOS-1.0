"""Loopback-only synthetic Matter AI worker. No Supabase credentials or file paths accepted."""
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

os.umask(0o077)
ort.disable_telemetry_events()
secret = os.environ["LEGALOS_LOCAL_AI_TOKEN"]
if len(secret) < 32:
    raise ValueError("Configure a random local token")
root = Path(os.environ["LEGALOS_MODEL_DIR"])
options = ort.SessionOptions()
options.intra_op_num_threads = 2


def load(name, length):
    folder = root / name
    tok = Tokenizer.from_file(str(folder / "tokenizer.json"))
    tok.enable_truncation(max_length=length)
    model = ort.InferenceSession(str(folder / "model_quantized.onnx"), options,
                                 providers=["CPUExecutionProvider"])

    def predict(question, context=None):
        encoded = tok.encode(question, context)
        inputs = {"input_ids": encoded.ids, "attention_mask": encoded.attention_mask,
                  "token_type_ids": encoded.type_ids}
        result = model.run(None, {i.name: np.array([inputs[i.name]], dtype=np.int64)
                                  for i in model.get_inputs()})
        return encoded, result
    return predict


embed = load("all-MiniLM-L6-v2", 256)
qa = load("distilbert-base-cased-distilled-squad", 512)
db = sqlite3.connect(root / "index.sqlite3")
db.execute("pragma secure_delete=on")
db.execute("create table if not exists vectors(scope text, chunk text, digest text, vector blob, "
           "created integer, primary key(scope,chunk))")
revision = hashlib.sha256((root / "all-MiniLM-L6-v2/model_quantized.onnx").read_bytes()).digest()


def vector(text):
    _, outputs = embed(text)
    value = outputs[0][0].mean(axis=0)
    return value / max(float(np.linalg.norm(value)), 1e-9)


def retrieve(data):
    scope, items = data["scope"], data["items"]
    if len(items) > 128:
        raise ValueError()
    query = vector(data["question"])
    scores, hits = [], 0
    with db:
        db.execute("delete from vectors where created < ?", (int(time.time()) - 86400,))
        if not items:
            db.execute("delete from vectors where scope=?", (scope,))
            return {"scores": [], "hits": 0}
        # Purge excluded versions on refresh. Only caller-supplied current chunks can score.
        db.execute("delete from vectors where scope=? and chunk not in (" +
                   ",".join("?" for _ in items) + ")", [scope, *[i["id"] for i in items]])
        for item in items:
            text = item["text"]
            digest = hashlib.sha256(revision + text.encode()).hexdigest()
            key = (scope, item["id"], digest)
            row = db.execute("select vector from vectors where scope=? and chunk=? and digest=?", key).fetchone()
            if row:
                value = np.frombuffer(row[0], dtype=np.float32)
                hits += 1
            else:
                value = vector(text)
                db.execute("insert or replace into vectors values(?,?,?,?,?)",
                           (*key, value.tobytes(), int(time.time())))
            scores.append(float(value @ query))
    return {"scores": scores, "hits": hits}


def answer(data):
    # Return only a span taken verbatim from a retrieved source, never decoded model tokens.
    best = None
    for n, passage in enumerate(data["passages"][:8]):
        enc, (starts, ends) = qa(data["question"], passage)
        for a in np.argsort(starts[0])[-15:]:
            for b in np.argsort(ends[0])[-15:]:
                if enc.sequence_ids[a] != 1 or enc.sequence_ids[b] != 1 or not a <= b < a + 48:
                    continue
                score = float(starts[0,a] + ends[0,b])
                span = passage[enc.offsets[a][0]:enc.offsets[b][1]].strip()
                if span and (best is None or score > best[0]):
                    best = (score, n, span)
    if best is None:
        raise ValueError()
    return {"index": best[1], "span": best[2]}


def ocr(data):
    binary = base64.b64decode(data["bytes"], validate=True)
    page = int(data["page"])
    if len(binary) > 1048576 or not 0 <= page <= 50:
        raise ValueError()
    with tempfile.TemporaryDirectory() as folder:
        if page:
            if not binary.startswith(b"%PDF-"):
                raise ValueError()
            subprocess.run(["pdftoppm", "-f", str(page), "-l", str(page), "-singlefile",
                            "-scale-to", "2000", "-gray", "-", "page"], input=binary,
                           cwd=folder, check=True, timeout=5, stderr=subprocess.DEVNULL)
            binary = (Path(folder) / "page.pgm").read_bytes()
        else:
            from PIL import Image
            from io import BytesIO
            with Image.open(BytesIO(binary), formats=["PNG", "JPEG"]) as image:
                if image.width * image.height > 10000000:
                    raise ValueError()
                image.verify()
        result = subprocess.run(["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "6"],
                                cwd=folder, input=binary, capture_output=True, check=True, timeout=6)
        return {"text": result.stdout.decode().strip()[:50000]}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        self.connection.settimeout(10)
        if not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + secret):
            return self.send_error(403)
        try:
            size = int(self.headers["Content-Length"])
            if not 0 < size <= 1600000:
                raise ValueError()
            payload = json.loads(self.rfile.read(size))
            response = json.dumps({"/rank": retrieve, "/answer": answer, "/ocr": ocr}[self.path](payload)).encode()
        except Exception:
            return self.send_error(422)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(response)


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
