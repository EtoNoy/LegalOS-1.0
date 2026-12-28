import hashlib
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

import managed as m


class Intake(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / 'ledger'
        self.root = Path(tmp.name).resolve() / 'source'
        self.root.mkdir()
        self.path = self.root / 'proof.txt'
        self.path.write_bytes(b'proof')
        self.job = dict(path='/'.join([str(uuid4()) for _ in range(3)]) + '/proof.txt',
                        size=5, digest=hashlib.sha256(b'proof').hexdigest(),
                        mime='text/plain', lease='lease')

    def plan(self):
        m.plan(self.db, self.root, 'a'*20, str(uuid4()), str(uuid4()))

    def states(self):
        with sqlite3.connect(self.db) as con:
            return dict(con.execute('select path,state from files'))

    def test_resume(self):
        self.plan()
        api = Mock()
        record = dict(self.job, status='uploading', version='one', present=False,
                      recorded=False, scan='pending', attempts=0)
        api.rpc.side_effect = [record, OSError(), dict(record, present=True), None,
                               dict(record, present=True, recorded=True, scan='clean'), None]
        for expected in ['retry', 'waiting', 'filed']:
            m.run(self.db, 1, lambda _: api)
            self.assertEqual(self.states()['proof.txt'], expected)
        api.request.assert_called_once()
        calls = api.rpc.call_args_list
        self.assertEqual(calls[0], calls[2])
        self.assertEqual(calls[0], calls[4])
        self.assertEqual(calls[-1].args, ('finalize_document_version',))

    def test_change(self):
        (self.root/'bad.txt').symlink_to(self.path)
        (self.root/'bad.exe').write_bytes(b'x')
        self.plan()
        self.path.write_bytes(b'other')
        api = Mock()
        m.run(self.db, 5, lambda _: api)
        api.rpc.assert_not_called()
        self.assertEqual(self.states(), {'proof.txt':'changed','bad.txt':'excluded','bad.exe':'excluded'})
        with sqlite3.connect(self.db) as con:
            self.assertEqual(len(list(m.review(con))), 3)

    def test_verdict(self):
        for data, mime in [(b'%PDF-no end','application/pdf'), (b'x\0','text/plain'), (b'\xff','text/csv')]:
            job = dict(self.job, size=len(data), digest=hashlib.sha256(data).hexdigest(), mime=mime)
            self.assertEqual(m.verdict(job,data,self.fail),'mismatch')
        self.assertEqual(m.verdict(self.job,b'other',self.fail),'mismatch')

    @patch('managed.socket.socket')
    def test_protocol(self, socket):
        sock = socket.return_value.__enter__.return_value
        for response, expected in [(b'OK\0','clean'),(b'Test FOUND\0','infected'),(b'OK','error'),(b'ERROR\0','error')]:
            sock.recv.side_effect = [b'stream: ',response,b'']
            api = Mock()
            api.rpc.side_effect = [self.job, True]
            api.request.return_value = b'proof'
            self.assertEqual(m.scan_one(api,'/socket'),expected)
            api.rpc.assert_called_with('intake_finish',_lease='lease',_verdict=expected)
            self.assertIn('/authenticated/',api.request.call_args.args[1])

    def test_download_failure(self):
        api = Mock()
        api.request.side_effect = TimeoutError()
        api.rpc.side_effect = [self.job, True]
        self.assertEqual(m.scan_one(api, '/socket'), 'error')
        api.rpc.assert_called_with('intake_finish', _lease='lease', _verdict='error')

    def test_lost_lease(self):
        api = Mock()
        api.request.return_value = b'proof'
        api.rpc.side_effect = [self.job, False]
        with patch('managed.clam', return_value='clean'), self.assertRaises(ValueError):
            m.scan_one(api, '/socket')

    def test_blocked(self):
        self.plan()
        api = Mock()
        api.rpc.return_value = dict(self.job, status='uploading', version='one', present=True,
                                    recorded=True, scan='error', attempts=3)
        m.run(self.db, 1, lambda _: api)
        self.assertEqual(self.states()['proof.txt'], 'blocked')
        api.rpc.assert_called_once()
        api.request.assert_not_called()
