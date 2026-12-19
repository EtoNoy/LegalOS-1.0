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


def load_manifest(source, require_current=False):
    pointers = {}
    available = set()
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
            scope = (row["firm_id"], row["document_id"])
            if row["status"] == "available":
                available.add((*scope, row["version_id"]))
            if require_current or "current_version_id" in row:
                pointer = row["current_version_id"]
                require(pointer is None or str(UUID(str(pointer))) == pointer, "invalid pointer")
                require(pointers.setdefault(scope, pointer) == pointer, "conflicting pointers")
            objects[path] = (line, row)
            versions.add(row["version_id"])
        except (KeyError, ValueError, TypeError) as error:
            raise ValueError(f"Invalid manifest at line {line}") from error
    require(objects, "Empty manifest")
    if pointers:
        require(all("current_version_id" in row for _, row in objects.values()), "Partial pointers")
        for scope, pointer in pointers.items():
            require(pointer is None or (*scope, pointer) in available, "Unlinked current version")
    return objects


def fail_walk(error):
    raise error


def reconcile(expected, source):
    """Compare restored metadata with authenticated inventory before consuming it."""
    header = json.loads(next(source, ""), object_pairs_hook=unique_fields)
    require(isinstance(header, dict) and header.get("format") == "legalos-restore-v1", "Bad header")
    errors = ("unlinked", "missing_available", "invalid_cleanup", "invalid_current")
    for key in (*errors, "objects", "absent_transfers"):
        require(type(header.get(key)) is int and header[key] >= 0, "Bad count")
    summary = {key: header[key] for key in (*errors, "absent_transfers")}
    summary.update(unmapped=0, different=0, incomplete=0)
    seen = set()
    for raw in source:
        row = json.loads(raw, object_pairs_hook=unique_fields)
        require(isinstance(row, dict) and row.get("present") is True, "Bad catalog row")
        path = row.get("path")
        # Orphans have no version path and are already counted by the query.
        if path is None and row.get("linked") is False:
            summary["unmapped"] += 1
            continue
        require(isinstance(path, str) and path not in seen, "Bad catalog path")
        seen.add(path)
        if path not in expected:
            continue
        line, original = expected[path]
        fields = ("firm_id", "document_id", "version_id", "status", "size", "content_type", "sha256")
        require(all(key in row for key in fields), "Missing catalog field")
        require(type(row.get("linked")) is bool and type(row.get("cleaned")) is bool, "Bad flags")
        require(all(isinstance(row[key], str) for key in fields[:4]), "Bad identity")
        if any(row[key] is None for key in ("size", "content_type", "sha256")):
            summary["incomplete"] += 1
        mismatch = any(row[key] is not None and (type(row[key]) is not type(original[key])
                                                  or row[key] != original[key]) for key in fields)
        if "current_version_id" in original:
            require("current_version_id" in row, "Missing catalog pointer")
            mismatch |= row["current_version_id"] != original["current_version_id"]
        if mismatch or not row["linked"] or row["cleaned"]:
            summary["different"] += 1
            print(f"Catalog mismatch at manifest line {line}", file=sys.stderr)
    require(len(seen) + summary["unmapped"] == header["objects"], "Truncated catalog")
    summary["unmapped"] += len(seen.symmetric_difference(expected))
    return summary


def verify(root, source, catalog=None, require_current=False):
    require(not require_current or catalog is not None, "Catalog required")
    expected = load_manifest(source, require_current)
    require(stat.S_ISDIR(os.lstat(root).st_mode), "Expected a directory")
    summary = dict(expected=len(expected), verified=0, missing=0, unexpected=0, damaged=0)
    if catalog is not None:
        summary["catalog"] = reconcile(expected, catalog)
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
            line, metadata = record
            size, digest = metadata["size"], metadata["sha256"]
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
    for line, _ in expected.values():
        print(f"Missing manifest line {line}", file=sys.stderr)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest")
    parser.add_argument("bucket_directory")
    parser.add_argument("--catalog", help="JSON Lines from restored_catalog.sql")
    parser.add_argument("--require-current", action="store_true",
                        help="Require a catalog and expected current_version_id for every object")
    args = parser.parse_args()
    if args.require_current and not args.catalog:
        parser.error("--require-current needs --catalog")
    try:
        with open(args.manifest, encoding="utf-8") as source:
            if args.catalog:
                with open(args.catalog, encoding="utf-8") as catalog:
                    result = verify(args.bucket_directory, source, catalog, args.require_current)
            else:
                result = verify(args.bucket_directory, source)
    except (OSError, ValueError):
        print("Verification incomplete. Check manifest format, access and export safety.", file=sys.stderr)
        return 2
    print(json.dumps(result))
    return int(result["verified"] != result["expected"] or result["unexpected"] != 0
               or any(result.get("catalog", {}).values()))


if __name__ == "__main__":
    sys.exit(main())
