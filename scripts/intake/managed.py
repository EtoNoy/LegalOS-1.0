"""Private, resumable single-matter intake. Run the scanner on a separate trusted host."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import fcntl
import hashlib
import http.client
import json
import io
import zipfile
import os
from pathlib import Path
import re
import socket
import sqlite3
import stat
import struct
import sys
import time
from urllib.parse import quote
from uuid import UUID, uuid4

LIMIT = 50 * 1024 * 1024


def require(ok):
    if not ok:
        raise ValueError("Invalid input")


def secret(name):
    path = Path(os.environ[name])
    # Do not silently weaken the no-symlink guarantee on platforms without
    # O_NOFOLLOW. The managed scanner is a Linux service and must fail closed.
    require(hasattr(os, "O_NOFOLLOW"))
    # O_NONBLOCK prevents a misconfigured FIFO/device path from hanging before fstat.
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | getattr(os, "O_CLOEXEC", 0)
    fd = os.open(path, flags)
    try:
        info = os.fstat(fd)
        require(
            stat.S_ISREG(info.st_mode)
            and info.st_uid == os.getuid()
            and info.st_nlink == 1
            and not info.st_mode & 0o077
            and 0 < info.st_size <= 4096
        )
        with os.fdopen(fd, "rb", closefd=True) as handle:
            fd = -1
            raw = handle.read(4097)
        require(len(raw) == info.st_size and len(raw) <= 4096)
        value = raw.decode("utf-8").strip()
        require(value and not re.search(r"\s", value))
        return value
    finally:
        if fd >= 0:
            os.close(fd)


def check_credential_scope(token, project, scanner):
    # Local configuration guard only. Supabase authenticates the token and enforces access.
    parts = token.split(".")
    require(len(parts) == 3 and all(re.fullmatch(r"[A-Za-z0-9_-]+", part) for part in parts))
    claims = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
    require(isinstance(claims, dict))
    if scanner:
        require(claims.get("role") == "service_role" and claims.get("ref") == project)
    else:
        require(claims.get("role") == "authenticated")
        require(claims.get("iss") == f"https://{project}.supabase.co/auth/v1")
        require(str(UUID(claims["sub"])) == claims["sub"])
    require(type(claims.get("exp")) is int and claims["exp"] > time.time())


class API:
    def __init__(self, project, scanner=False):
        require(re.fullmatch("[a-z]{20}", project))
        self.host = project + ".supabase.co"
        self.token = secret("INTAKE_SERVICE_FILE" if scanner else "INTAKE_USER_FILE")
        check_credential_scope(self.token, project, scanner)
        self.key = self.token if scanner else os.environ["INTAKE_PUBLIC_KEY"]
        if not scanner:
            require(self.key.startswith("sb_publishable_"))

    def request(self, method, path, body=None, mime="application/json"):
        connection = http.client.HTTPSConnection(self.host, timeout=90)
        try:
            connection.request(method, path, body, {"Content-Type": mime, "apikey": self.key,
                               "Authorization": "Bearer " + self.token})
            response = connection.getresponse()
            if response.status in (401, 403):
                raise PermissionError("Access denied")
            require(200 <= response.status < 300)
            data = response.read(LIMIT + 1)
            require(len(data) <= LIMIT)
            return data
        finally:
            connection.close()

    def rpc(self, name, **args):
        result = self.request("POST", "/rest/v1/rpc/" + name, json.dumps(args).encode())
        return json.loads(result) if result else None


def object_path(path):
    parts = path.split("/")
    require(len(parts) == 4 and all(str(UUID(x)) == x for x in parts[:3]))
    require(parts[-1] not in ("", ".", ".."))
    return "/storage/v1/object/legal-documents/" + quote(path, safe="/")


def download_path(path):
    return object_path(path).replace("/object/", "/object/authenticated/", 1)


def verdict(job, data, scanner):
    if len(data) != job["size"] or hashlib.sha256(data).hexdigest() != job["digest"]:
        return "mismatch"
    if not matches_format(data, job["mime"]):
        return "mismatch"
    return scanner(data)


MIME = {".pdf": "application/pdf", ".txt": "text/plain", ".csv": "text/csv"}


OFFICE_PARTS = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "word/document.xml",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xl/workbook.xml",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "ppt/presentation.xml",
}


def matches_format(data, mime):
    if mime == "application/pdf":
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            return False
    elif mime == "image/jpeg":
        return data.startswith(b"\xff\xd8\xff")
    elif mime == "image/png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    elif mime == "image/tiff":
        return data.startswith((b"II*\x00", b"MM\x00*"))
    elif mime == "image/webp":
        return data.startswith(b"RIFF") and data[8:12] == b"WEBP"
    elif mime == "application/rtf":
        return data.startswith(b"{\\rtf")
    elif mime in ("application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint"):
        return data.startswith(bytes.fromhex("d0cf11e0a1b11ae1"))
    elif mime in OFFICE_PARTS:
        # Inspect the ZIP directory only. ClamAV separately scans the original stream.
        if not data.startswith(b"PK\x03\x04"):
            return False
        end = data.rfind(b"PK\x05\x06", max(0, len(data)-65557))
        if end < 0 or end+22 > len(data):
            return False
        count, size, offset, comment = struct.unpack_from("<HIIH", data, end+10)
        if count == 65535 or size > 8*1024*1024 or offset+size != end or end+22+comment != len(data):
            return False
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                entries = archive.infolist()
                names = archive.namelist()
                return (len(entries) == count and names.count("[Content_Types].xml") == 1
                        and names.count(OFFICE_PARTS[mime]) == 1
                        and all(not entry.flag_bits & 1 for entry in entries))
        except (zipfile.BadZipFile, ValueError, NotImplementedError, EOFError, struct.error):
            return False
    elif mime in ("text/plain", "text/csv", "message/rfc822"):
        try:
            if b"\0" in data or not data.decode("utf-8-sig").strip():
                return False
        except UnicodeDecodeError:
            return False
    else:
        return False
    return True


def audit(db, expected):
    """Inspect the frozen source without credentials, remote requests or ledger writes."""
    require(1 <= expected <= 15000)
    with sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True) as con:
        root = Path(con.execute("select root from scope").fetchone()[0])
        require(root.is_dir() and root.resolve(strict=True) == root)
        rows = {path: (digest, size, state) for path, digest, size, state in
                con.execute("select path,digest,size,state from files")}
    report = dict(planned=len(rows), valid=0, added=0, missing=0, unreadable=0,
                  changed=0, excluded=0, malformed=0, repeated_content=0,
                  source_bytes=0, largest_file_bytes=0, previously_attempted=0)
    seen = set()
    def failed(error):
        raise error
    for folder, dirs, names in os.walk(root, onerror=failed):
        require(not any((Path(folder) / d).is_symlink() for d in dirs))
        for name in names:
            path = str((Path(folder) / name).relative_to(root))
            row = rows.pop(path, None)
            if row is None:
                report["added"] += 1
                continue
            digest, size, state = row
            if state == "excluded":
                report["excluded"] += 1
                continue
            if state != "queued":
                report["previously_attempted"] += 1
            try:
                data = read_file(root, path)
            except (OSError, ValueError):
                report["unreadable"] += 1
                continue
            if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
                report["changed"] += 1
                continue
            if not matches_format(data, MIME.get(Path(path).suffix)):
                report["malformed"] += 1
                continue
            report["valid"] += 1
            report["source_bytes"] += size
            report["largest_file_bytes"] = max(report["largest_file_bytes"], size)
            report["repeated_content"] += int(digest in seen)
            seen.add(digest)
    report["missing"] = len(rows)
    report["source_matches_plan"] = (report["planned"] == expected == report["valid"]
                                     and not report["added"])
    if report["source_matches_plan"]:
        # One scanner download per file, canary readback, then whole-ledger verification.
        # First file order can vary after recovery, so budget for the largest canary.
        report["planned_download_bytes"] = (2 * report["source_bytes"] +
                                             (report["largest_file_bytes"] if expected > 1 else 0))
    return report


def clam(data, endpoint):
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(60)
        sock.connect(endpoint)
        sock.sendall(b"zINSTREAM\0")
        for start in range(0, len(data), 65536):
            block = data[start:start + 65536]
            sock.sendall(struct.pack("!I", len(block)) + block)
        sock.sendall(bytes(4))
        result = b""
        while len(result) < 4096 and not result.endswith(b"\0"):
            block = sock.recv(4096)
            if not block:
                break
            result += block
        if result == b"stream: OK\0":
            return "clean"
        if result.startswith(b"stream: ") and result.endswith(b" FOUND\0"):
            return "infected"
        return "error"


def scan_one(api, endpoint):
    job = api.rpc("intake_claim")
    if not job:
        return None
    outcome = "error"
    try:
        data = api.request("GET", download_path(job["path"]))
        outcome = verdict(job, data, lambda b: clam(b, endpoint))
    except (OSError, ValueError, http.client.HTTPException):
        pass
    require(api.rpc("intake_finish", _lease=job["lease"], _verdict=outcome) is True)
    return outcome


def read_file(root, relative):
    file = root / relative
    require(file.resolve(strict=True) == file and root in file.parents)
    fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as handle:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and 0 < info.st_size <= LIMIT)
        data = handle.read(LIMIT + 1)
        require(len(data) == info.st_size and info.st_ctime_ns == os.fstat(fd).st_ctime_ns)
        return data


def plan(db, root, project, firm, matter):
    require(re.fullmatch("[a-z]{20}", project))
    require(root.is_dir() and not db.exists() and root not in db.resolve().parents)
    def failed(error):
        raise error
    with sqlite3.connect(db) as con:
        con.execute("begin")
        con.execute("create table scope(root, project, firm, matter)")
        con.execute("insert into scope values(?,?,?,?)", (str(root), project, str(UUID(firm)), str(UUID(matter))))
        con.execute("create table files(item text primary key, path text unique, digest, size, state, version)")
        for folder, dirs, names in os.walk(root, onerror=failed):
            require(not any((Path(folder) / d).is_symlink() for d in dirs))
            for name in sorted(names):
                relative = str((Path(folder) / name).relative_to(root))
                state, digest, size = "queued", None, None
                try:
                    require(re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9_. -]{0,235}\.(pdf|txt|csv)", name) and ".." not in name)
                    data = read_file(root, relative)
                    digest, size = hashlib.sha256(data).hexdigest(), len(data)
                except (OSError, ValueError):
                    state = "excluded"
                con.execute("insert into files values(?,?,?,?,?,null)", (str(uuid4()), relative, digest, size, state))


def step(api, root, firm, matter, row):
    item, path, digest, size, _, version = row
    data = read_file(root, path)
    if hashlib.sha256(data).hexdigest() != digest:
        return "changed", version
    record = api.rpc("intake_prepare", _firm=firm, _matter=matter, _item=item,
                     _filename=Path(path).name, _size=size, _digest=digest)
    require(
        isinstance(record, dict)
        and isinstance(record.get("version"), str)
        and str(UUID(record["version"])) == record["version"]
        and isinstance(record.get("status"), str)
        and record.get("scan") in ("pending", "scanning", "clean", "infected", "mismatch", "error")
        and type(record.get("present")) is bool
        and (type(record.get("recorded")) is bool or
             ("recorded" in record and record["recorded"] is None
              and record["scan"] == "pending" and record["status"] == "uploading"))
        and type(record.get("attempts")) is int
        and 0 <= record["attempts"] <= 3
        and isinstance(record.get("path"), str)
    )
    parts = record["path"].split("/")
    expected_mime = MIME.get(Path(path).suffix.lower())
    require(
        expected_mime is not None
        and record["mime"] == expected_mime
        and len(parts) == 4
        and parts[0] == firm
        and all(str(UUID(part)) == part for part in parts[:3])
        and parts[3] == Path(path).name
    )
    require(not version or record["version"] == version)
    version = record["version"]
    # Never rewrite a fenced object or trust an inconsistent replay.
    if record["scan"] != "pending":
        require(record["present"] and record["recorded"])
    if record["status"] == "available":
        require(record["scan"] == "clean")
        return "filed", version
    if record["status"] != "uploading" or record["scan"] in ("mismatch", "infected"):
        return "blocked", version
    if record["scan"] == "scanning":
        return "waiting", version
    if not record["present"]:
        api.request("POST", object_path(record["path"]), data, record["mime"])
    if not record["recorded"]:
        api.rpc("record_document_version_checksum", _firm_id=firm, _version_id=version, _content_sha256=digest)
    if record["scan"] == "clean":
        finalized = api.rpc("finalize_document_version", _firm_id=firm, _version_id=version)
        # PostgREST returns the finalised composite row. Never mark the local
        # ledger as filed merely because the RPC call did not raise an error.
        require(
            isinstance(finalized, dict)
            and finalized.get("id") == version
            and finalized.get("status") == "available"
        )
        return "filed", version
    if record["attempts"] >= 3 and record["scan"] == "error":
        return "blocked", version
    return "waiting", version


def run(db, limit, factory=API, *, pending_only=False):
    with sqlite3.connect(db) as con:
        root, project, firm, matter = con.execute("select * from scope").fetchone()
        api = factory(project)
        query = ("select * from files where state in ('retry','waiting') order by rowid limit ?"
                 if pending_only else
                 "select * from files where state in ('queued','retry','waiting') order by rowid limit ?")
        rows = con.execute(query, (limit,)).fetchall()
        for row in rows:
            try:
                state, version = step(api, Path(root), firm, matter, row)
            except PermissionError:
                raise
            except (OSError, ValueError, http.client.HTTPException):
                state, version = "retry", row[-1]
            with con:
                con.execute("update files set state=?, version=?, rowid=(select max(rowid)+1 from files) where item=?",
                            (state, version, row[0]))


def review(con):
    # Explicit local review only. Never put source names in routine job logs.
    for path, state, item, version in con.execute(
            "select path,state,item,version from files where state not in ('queued','filed') order by path"):
        yield dict(path=path, state=state, item=item, version=version)


def scanner_ready(endpoint):
    # VERSION dates use the daemon's local timezone. Keep both processes on UTC.
    with socket.socket(socket.AF_UNIX) as sock:
        sock.settimeout(5)
        sock.connect(endpoint)
        sock.sendall(b"zVERSION\0")
        reply = b""
        while len(reply) < 512 and not reply.endswith(b"\0"):
            block = sock.recv(512)
            require(block)
            reply += block
    require(reply.endswith(b"\0"))
    engine, revision, stamp = reply[:-1].decode("ascii").split("/")
    require(engine.startswith("ClamAV ") and int(revision) > 0)
    updated = time.mktime(time.strptime(stamp, "%a %b %d %H:%M:%S %Y"))
    require(0 <= time.time() - updated <= 48 * 3600)


def scanner_preflight(endpoint):
    scanner_ready(endpoint)
    # Harmless industry-standard EICAR test, sent only to the local socket.
    probe = br"X5O!P%@AP[4\PZX54(P^)7CC)7}$" + b"EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
    require(clam(b"LegalOS scanner health check", endpoint) == "clean")
    require(clam(probe, endpoint) == "infected")


def verify(db, expected, factory=API, workers=1, *, canary=False):
    require(1 <= workers <= 4)
    # No prepare RPC. A readback should never create or alter a filing.
    with sqlite3.connect(db) as con:
        _, project, firm, matter = con.execute("select * from scope").fetchone()
        firm, matter = str(UUID(firm)), str(UUID(matter))
        count, filed, distinct = con.execute(
            "select count(*),sum(state='filed'),count(distinct version) from files").fetchone()
        require(count == expected and filed == distinct == (1 if canary else expected))
        api = factory(project)

        def check(record):
            version, size, digest = record
            version = str(UUID(version))
            query = ("/rest/v1/document_versions?select=storage_path,file_size,content_sha256,document_id"
                     f"&firm_id=eq.{firm}&id=eq.{version}&status=eq.available&storage_cleaned_at=is.null")
            result = json.loads(api.request("GET", query))
            require(len(result) == 1)
            row = result[0]
            doc = str(UUID(row["document_id"]))
            path = row["storage_path"]
            require(path.startswith(f"{firm}/{doc}/") and row["content_sha256"] == digest
                    and row["file_size"] == size and 0 < size <= LIMIT)
            current = (f"/rest/v1/documents?select=id&firm_id=eq.{firm}&matter_id=eq.{matter}"
                       f"&id=eq.{doc}&current_version_id=eq.{version}&status=neq.archived")
            require(json.loads(api.request("GET", current)) == [{"id": doc}])
            data = api.request("GET", download_path(path))
            require(len(data) == size and hashlib.sha256(data).hexdigest() == digest)
            require(json.loads(api.request("GET", current)) == [{"id": doc}])
            return size

        total = 0
        # Bound memory and requests after a failure. Each API request owns its connection.
        rows = con.execute("select version,size,digest from files where state='filed'")
        with ThreadPoolExecutor(max_workers=workers) as pool:
            while batch := rows.fetchmany(workers):
                total += sum(pool.map(check, batch))
        return {"verified": filed, "bytes": total}


def transfer(db, expected, factory=API, wait=time.sleep, *, max_source_bytes=None):
    """Drain one canary, then batches of 100. Caller holds the ledger lock."""
    report = audit(db, expected)
    require(report["source_matches_plan"])
    if max_source_bytes is not None:
        require(max_source_bytes > 0 and report["source_bytes"] <= max_source_bytes)
    require(not os.getenv("INTAKE_SERVICE_FILE"))
    stalled = 0
    last = None
    while True:
        with sqlite3.connect(db) as con:
            counts = dict(con.execute("select state,count(*) from files group by state"))
        print(json.dumps(counts), flush=True)
        require(set(counts) <= {"queued", "waiting", "filed"})
        filed = counts.get("filed", 0)
        if filed == expected:
            return verify(db, expected, factory)
        waiting = counts.get("waiting", 0)
        if waiting:
            stalled = stalled + 1 if last == filed else 0
            require(stalled < 10)
            wait(min(60, 5 * 2 ** stalled))
            run(db, 100, factory, pending_only=True)
        else:
            stalled = 0
            if filed == 1 and expected > 1:
                # Read the canary back before sending a second file.
                verify(db, expected, factory, canary=True)
            run(db, 100 if filed else 1, factory)
        last = filed


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["transfer","plan","audit","run","status","scan","review","verify","check-scanner"])
    parser.add_argument("--db", type=Path)
    parser.add_argument("--root", type=Path)
    for arg in ["firm","matter","project","socket"]:
        parser.add_argument("--"+arg)
    parser.add_argument("--limit",type=int,default=100)
    parser.add_argument("--expected", type=int)
    parser.add_argument("--workers", type=int, choices=range(1, 5))
    parser.add_argument("--max-source-bytes", type=int,
                        help="Reject a transfer before network access if total planned source bytes exceed this ceiling")
    args = parser.parse_args()
    require(args.max_source_bytes is None or args.action == "transfer")
    require(args.workers is None or args.action == "verify")
    if args.action == "check-scanner":
        require(args.socket and os.path.isabs(args.socket))
        scanner_preflight(args.socket)
        print("Scanner freshness and both control verdicts verified.")
        return
    require(1 <= args.limit <= 15000)
    if args.action == "scan":
        require(args.socket and os.path.isabs(args.socket))
        api = API(args.project, True)
        checked = None
        alerts = False
        for _ in range(args.limit):
            if checked is None or time.monotonic() - checked >= 60:
                scanner_preflight(args.socket)
                checked = time.monotonic()
            outcome = scan_one(api, args.socket)
            if not outcome:
                break
            print(outcome)
            alerts |= outcome != "clean"
        if alerts:
            sys.exit(4)
        return
    db = args.db
    require(db and not db.is_symlink())
    if args.action == "plan":
        plan(db,args.root.resolve(strict=True),args.project,args.firm,args.matter)
    require(db.is_file() and db.stat().st_uid == os.getuid() and not db.stat().st_mode & 0o077)
    if args.action in ("run","verify","audit","transfer"):
        with db.open("rb") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if args.action == "transfer":
                require(args.expected is not None and args.limit == 100)
                print(json.dumps(transfer(db, args.expected, max_source_bytes=args.max_source_bytes)))
                return
            if args.action == "audit":
                require(args.expected is not None)
                report = audit(db, args.expected)
                print(json.dumps(report))
                if not report["source_matches_plan"]:
                    sys.exit(3)
                return
            if args.action == "verify":
                require(args.expected and 1 <= args.expected <= 15000)
                print(json.dumps(verify(db,args.expected,workers=args.workers or 1)))
                return
            run(db,args.limit)
    with sqlite3.connect(db) as con:
        if args.action == "review":
            for entry in review(con):
                print(json.dumps(entry))
            return
        counts = dict(con.execute("select state,count(*) from files group by state"))
    print(json.dumps(counts))
    if args.action=="run" and set(counts)!={"filed"}:
        sys.exit(3)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, AttributeError, KeyError, sqlite3.Error, http.client.HTTPException):
        sys.exit("Intake incomplete. Check configuration, access, source and service health.")
