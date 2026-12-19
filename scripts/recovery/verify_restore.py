"""Check a read-only local export against an independently authenticated manifest."""

import argparse
import hashlib
import json
import os
import re
import stat
import sys
from uuid import UUID


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON field")
        result[key] = value
    return result


def load_manifest(source):
    objects = {}
    versions = set()
    for line, raw in enumerate(source, 1):
        try:
            row = json.loads(raw, object_pairs_hook=unique_fields)
            require(isinstance(row, dict), "expected object")
            require(row["bucket"] == "legal-documents", "wrong bucket")
            for key in ("firm_id", "document_id", "version_id"):
                require(str(UUID(str(row[key]))) == row[key], "invalid identifier")
            path = row["path"]
            require(isinstance(path, str) and "\\" not in path and "\x00" not in path, "invalid path")
            parts = path.split("/")
            require(len(parts) >= 3 and not {"", ".", ".."}.intersection(parts), "unsafe path")
            require(parts[:2] == [row["firm_id"], row["document_id"]], "wrong path scope")
            require(path not in objects and row["version_id"] not in versions, "duplicate entry")
            require(type(row["size"]) is int and row["size"] >= 0, "invalid size")
            require(re.fullmatch("[a-f0-9]{64}", row["sha256"]), "invalid digest")
            require(row["status"] in ("available", "failed", "uploading"), "invalid status")
            require(isinstance(row["content_type"], str) and row["content_type"].strip(), "invalid type")
            objects[path] = (line, row["size"], row["sha256"])
            versions.add(row["version_id"])
        except (KeyError, ValueError, TypeError) as error:
            raise ValueError(f"Invalid manifest at line {line}") from error
    require(objects, "Empty manifest")
    return objects


def fail_walk(error):
    raise error


def verify(root, source):
    expected = load_manifest(source)
    require(stat.S_ISDIR(os.lstat(root).st_mode), "Expected a directory")
    summary = dict(expected=len(expected), verified=0, missing=0, unexpected=0, damaged=0)
    # Only open names enumerated under the export, never paths from the manifest.
    for directory, folders, files, parent in os.fwalk(root, onerror=fail_walk, follow_symlinks=False):
        for folder in folders:
            info = os.stat(folder, dir_fd=parent, follow_symlinks=False)
            require(stat.S_ISDIR(info.st_mode), "Unexpected directory link")
        for name in files:
            path = os.path.relpath(os.path.join(directory, name), root)
            info = os.stat(name, dir_fd=parent, follow_symlinks=False)
            require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, "Unsafe entry")
            record = expected.pop(path, None)
            if record is None:
                summary["unexpected"] += 1
                continue
            line, size, digest = record
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
            with os.fdopen(fd, "rb") as stream:
                current = os.fstat(fd)
                require(os.path.samestat(info, current), "Export changed")
                valid = current.st_size == size and hashlib.file_digest(stream, "sha256").hexdigest() == digest
                final = os.fstat(fd)
                require(current.st_ctime_ns == final.st_ctime_ns, "Export changed")
            if valid:
                summary["verified"] += 1
            else:
                summary["damaged"] += 1
                print(f"Mismatch at manifest line {line}", file=sys.stderr)
    summary["missing"] = len(expected)
    for line, _, _ in expected.values():
        print(f"Missing manifest line {line}", file=sys.stderr)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest")
    parser.add_argument("bucket_directory")
    args = parser.parse_args()
    try:
        with open(args.manifest, encoding="utf-8") as source:
            result = verify(args.bucket_directory, source)
    except (OSError, ValueError):
        print("Verification incomplete. Check manifest format, access and export safety.", file=sys.stderr)
        return 2
    print(json.dumps(result))
    return int(result["verified"] != result["expected"] or result["unexpected"] != 0)


if __name__ == "__main__":
    sys.exit(main())
