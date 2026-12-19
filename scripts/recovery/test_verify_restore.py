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

    def check_export(self, status, records=None):
        data = [self.row] if records is None else records
        self.manifest.write_text("".join(json.dumps(item) + "\n" for item in data))
        run = subprocess.run([sys.executable, Path(__file__).with_name("verify_restore.py"),
                              self.manifest, self.root], capture_output=True, text=True)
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
