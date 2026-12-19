import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4


class RestoreChecks(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name) / "bucket"
        self.manifest = self.root.parent / "inventory.jsonl"
        firm, document = str(uuid4()), str(uuid4())
        self.file = self.root / firm / document / "confidential.pdf"
        self.file.parent.mkdir(parents=True)
        self.file.write_bytes(b"abc")
        self.row = dict(bucket="legal-documents", path=str(self.file.relative_to(self.root)),
                        firm_id=firm, document_id=document, version_id=str(uuid4()),
                        size=3, content_type="application/pdf", status="available",
                        sha256=hashlib.sha256(b"abc").hexdigest())

    def check_export(self, status, records=None, catalog=None, strict=False):
        data = [self.row] if records is None else records
        self.manifest.write_text("".join(json.dumps(item) + "\n" for item in data))
        extra = []
        if catalog is not None:
            path = self.root.parent / "catalog.jsonl"
            path.write_text("".join(json.dumps(item) + "\n" for item in catalog))
            extra = ["--catalog", path]
        if strict:
            extra.append("--require-current")
        run = subprocess.run([sys.executable, Path(__file__).with_name("verify_restore.py"),
                              self.manifest, self.root, *extra], capture_output=True, text=True)
        self.assertEqual(run.returncode, status, run.stderr)
        self.assertNotIn("confidential", run.stdout + run.stderr)
        self.assertNotIn(self.row["firm_id"], run.stdout + run.stderr)
        return json.loads(run.stdout) if run.stdout else None

    def test_success(self):
        self.assertEqual(self.check_export(0)["verified"], 1)

    def test_same_length_corruption_and_truncation(self):
        for content in (b"abd", b"ab"):
            self.file.write_bytes(content)
            self.assertEqual(self.check_export(1)["damaged"], 1)

    def test_missing_and_unexpected(self):
        self.file.rename(self.root / "unexpected")
        result = self.check_export(1)
        self.assertEqual((result["missing"], result["unexpected"]), (1, 1))

    def test_symlink(self):
        self.file.unlink()
        self.file.symlink_to(self.manifest)
        self.check_export(2)

    def test_bad_inventory(self):
        for records in ([], [self.row, self.row], [dict(self.row, path="../outside")],
                        [dict(self.row, firm_id=str(uuid4()))], [dict(self.row, size=True)]):
            self.check_export(2, records)

    def inventory(self, **changes):
        header = dict(format="legalos-restore-v1", objects=1, unlinked=0, missing_available=0,
                      invalid_cleanup=0, absent_transfers=0, invalid_current=0)
        return [header, dict(self.row, present=True, linked=True, cleaned=False) | changes]

    def test_strict_current_version(self):
        current = self.row["version_id"]
        row = dict(self.row, current_version_id=current)
        self.check_export(0, [row], self.inventory(current_version_id=current), strict=True)
        self.check_export(2, [row], self.inventory(), strict=True)
        self.check_export(2, catalog=self.inventory(), strict=True)
        self.check_export(2, [row], strict=True)
        result = self.check_export(1, [row], self.inventory(current_version_id=None), strict=True)
        self.assertEqual(result["catalog"]["different"], 1)

    def test_invalid_manifest_pointers(self):
        self.check_export(2, [dict(self.row, current_version_id=str(uuid4()))])
        first = dict(self.row, current_version_id=self.row["version_id"])
        second = dict(self.row, path=self.row["path"] + ".2", version_id=str(uuid4()))
        self.check_export(2, [first, second])
        self.check_export(2, [first, dict(second, current_version_id=None)])
        self.check_export(2, [dict(first, status="failed")])

    def test_catalog(self):
        result = self.check_export(0, catalog=self.inventory())
        self.assertFalse(any(result["catalog"].values()))
        for key in ["unlinked", "missing_available", "invalid_cleanup", "absent_transfers", "invalid_current"]:
            catalog = self.inventory()
            catalog[0][key] = 1
            self.assertEqual(self.check_export(1, catalog=catalog)["catalog"][key], 1)

    def test_metadata_mismatch_with_intact_bytes(self):
        for field, value in [("firm_id", str(uuid4())), ("document_id", str(uuid4())),
                             ("version_id", str(uuid4())), ("status", "failed"), ("linked", False), ("cleaned", True), ("size", 4),
                             ("content_type", "text/plain"), ("sha256", "a" * 64)]:
            result = self.check_export(1, catalog=self.inventory(**{field: value}))
            self.assertEqual(result["verified"], 1)
            self.assertEqual(result["catalog"]["different"], 1)

    def test_unmatched_and_legacy_metadata(self):
        result = self.check_export(1, catalog=self.inventory(sha256=None))
        self.assertEqual(result["catalog"]["incomplete"], 1)
        result = self.check_export(1, catalog=self.inventory(path="other"))
        self.assertEqual(result["catalog"]["unmapped"], 2)

    def test_catalog_truncation_duplicate_and_malformed(self):
        header, row = self.inventory()
        for catalog in [[], [header], [header, row, row], [header, {}], [[], row], self.inventory(version_id=None)]:
            self.check_export(2, catalog=catalog)
