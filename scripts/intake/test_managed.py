import hashlib
import os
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
        self.firm = str(uuid4())
        self.matter = str(uuid4())
        m.plan(self.db, self.root, 'a'*20, self.firm, self.matter)
        self.job['path'] = f"{self.firm}/{uuid4()}/{uuid4()}/proof.txt"

    def states(self):
        with sqlite3.connect(self.db) as con:
            return dict(con.execute('select path,state from files'))


    def test_secret_file_is_opened_without_following_symlinks(self):
        secret = self.root / 'service-token'
        secret.write_text('token-value')
        secret.chmod(0o600)
        with patch.dict(os.environ, {'INTAKE_TEST_SECRET': str(secret)}):
            self.assertEqual(m.secret('INTAKE_TEST_SECRET'), 'token-value')

        link = self.root / 'secret-link'
        link.symlink_to(secret)
        with patch.dict(os.environ, {'INTAKE_TEST_SECRET': str(link)}):
            with self.assertRaises(OSError):
                m.secret('INTAKE_TEST_SECRET')

    @unittest.skipUnless(hasattr(os, "mkfifo"), "FIFO creation is unavailable")
    def test_secret_file_rejects_fifo_without_blocking(self):
        fifo = self.root / 'secret-pipe'
        os.mkfifo(fifo, 0o600)
        with patch.dict(os.environ, {'INTAKE_TEST_SECRET': str(fifo)}):
            with self.assertRaises(ValueError):
                m.secret('INTAKE_TEST_SECRET')

    def test_secret_file_fails_closed_without_no_follow_support(self):
        secret = self.root / 'service-token'
        secret.write_text('token-value')
        secret.chmod(0o600)
        with patch.dict(os.environ, {'INTAKE_TEST_SECRET': str(secret)}):
            no_follow = os.O_NOFOLLOW
            del os.O_NOFOLLOW
            try:
                with self.assertRaises(ValueError):
                    m.secret('INTAKE_TEST_SECRET')
            finally:
                os.O_NOFOLLOW = no_follow

    def test_secret_file_rejects_permissive_or_oversized_files(self):
        secret = self.root / 'service-token'
        secret.write_text('token-value')
        with patch.dict(os.environ, {'INTAKE_TEST_SECRET': str(secret)}):
            secret.chmod(0o644)
            with self.assertRaises(ValueError):
                m.secret('INTAKE_TEST_SECRET')
            secret.chmod(0o600)
            secret.write_text('x' * 4097)
            with self.assertRaises(ValueError):
                m.secret('INTAKE_TEST_SECRET')

    def test_resume(self):
        self.plan()
        api = Mock()
        version = str(uuid4())
        record = dict(self.job, status='uploading', version=version, present=False,
                      recorded=None, scan='pending', attempts=0)
        api.rpc.side_effect = [record, OSError(), dict(record, present=True), None,
                               dict(record, present=True, recorded=True, scan='scanning'),
                               dict(record, present=True, recorded=True, scan='clean'),
                               {'id': version, 'status': 'available'}]
        for expected in ['retry', 'waiting', 'waiting', 'filed']:
            m.run(self.db, 1, lambda _: api)
            self.assertEqual(self.states()['proof.txt'], expected)
        api.request.assert_called_once()
        calls = api.rpc.call_args_list
        self.assertEqual(calls[0], calls[2])
        self.assertEqual(calls[0], calls[4])
        self.assertEqual(calls[-1].args, ('finalize_document_version',))

    def test_finalisation_must_confirm_the_expected_available_version(self):
        self.plan()
        api = Mock()
        version = str(uuid4())
        record = dict(self.job, status='uploading', version=version, present=True,
                      recorded=True, scan='clean', attempts=1)
        api.rpc.return_value = record
        m.run(self.db, 1, lambda _: api)
        self.assertEqual(self.states()['proof.txt'], 'retry')
        self.assertEqual(api.rpc.call_args.args, ('finalize_document_version',))

        # A lost response can be reconciled safely on the next prepare call.
        api.rpc.return_value = dict(record, status='available')
        m.run(self.db, 1, lambda _: api)
        self.assertEqual(self.states()['proof.txt'], 'filed')

    def test_malformed_prepare_response_is_retried_not_marked_filed(self):
        self.plan()
        api = Mock()
        api.rpc.return_value = None
        m.run(self.db, 1, lambda _: api)
        self.assertEqual(self.states()['proof.txt'], 'retry')
        api.rpc.return_value = {
            'version': 'not-a-uuid',
            'status': 'available',
            'scan': 'clean',
            'present': True,
            'recorded': True,
            'attempts': 1,
            'mime': 'text/plain',
            'path': self.job['path'],
        }
        m.run(self.db, 1, lambda _: api)
        self.assertEqual(self.states()['proof.txt'], 'retry')

        version = str(uuid4())
        document = str(uuid4())
        with sqlite3.connect(self.db) as con:
            firm, = con.execute('select firm from scope').fetchone()
        api.rpc.return_value = {
            'version': version,
            'status': 'available',
            'scan': 'clean',
            'present': True,
            'recorded': True,
            'attempts': 1,
            'mime': 'text/plain',
            'path': f"{str(uuid4())}/{document}/{version}/proof.txt",
        }
        m.run(self.db, 1, lambda _: api)
        self.assertEqual(self.states()['proof.txt'], 'retry')

        api.rpc.return_value['path'] = f"{firm}/{document}/{version}/proof.txt"
        api.rpc.return_value['mime'] = 'application/pdf'
        m.run(self.db, 1, lambda _: api)
        self.assertEqual(self.states()['proof.txt'], 'retry')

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
        api.rpc.return_value = dict(self.job, status='uploading', version=str(uuid4()), present=True,
                                    recorded=True, scan='error', attempts=3)
        m.run(self.db, 1, lambda _: api)
        self.assertEqual(self.states()['proof.txt'], 'blocked')
        api.rpc.assert_called_once()
        api.request.assert_not_called()

    @patch('managed.socket.socket')
    def test_signature_age(self, socket):
        connection = socket.return_value.__enter__.return_value
        now = m.time.time()
        for age in (10, 49*3600, -600):
            stamp = m.time.strftime('%a %b %d %H:%M:%S %Y', m.time.localtime(now-age))
            connection.recv.return_value = f'ClamAV 1.4.6/123/{stamp}\0'.encode()
            if age == 10:
                m.scanner_ready('/socket')
            else:
                with self.assertRaises(ValueError):
                    m.scanner_ready('/socket')
        connection.recv.return_value = b'ClamAV 1.4.6\0'
        with self.assertRaises(ValueError):
            m.scanner_ready('/socket')

    def test_reconcile(self):
        self.plan()
        version = str(uuid4())
        doc = str(uuid4())
        with sqlite3.connect(self.db) as con:
            firm, = con.execute('select firm from scope').fetchone()
            con.execute("update files set state='filed',version=?", (version,))
        api = Mock()
        current = m.json.dumps([dict(id=doc)])
        meta = m.json.dumps([dict(document_id=doc, storage_path=f'{firm}/{doc}/{uuid4()}/proof.txt',
                                  file_size=5, content_sha256=self.job['digest'])])
        with self.assertRaises(ValueError):
            m.verify(self.db, 2, lambda _: api)
        api.request.assert_not_called()
        for data, after in [(b'other',current),(b'proof','[]')]:
            api.request.side_effect = [meta, current, data, after]
            with self.assertRaises(ValueError):
                m.verify(self.db, 1, lambda _: api)
        api.request.side_effect = [meta, current, b'proof', current]
        self.assertEqual(m.verify(self.db, 1, lambda _: api), {'verified':1, 'bytes':5})
        self.assertTrue(all(c.args[0]=='GET' for c in api.request.call_args_list))

    @patch('managed.API')
    @patch('managed.scanner_preflight')
    @patch('managed.scan_one')
    def test_scan_stops_before_claim_and_reports_alerts(self, claim, ready, api):
        with patch('sys.argv',['managed.py','scan','--socket','/socket','--project','a'*20]), \
                patch('managed.os.umask'), patch('builtins.print'):
            ready.side_effect = ValueError()
            with self.assertRaises(ValueError):
                m.main()
            claim.assert_not_called()
            ready.side_effect = None
            claim.side_effect = ['infected','clean',None]
            with self.assertRaises(SystemExit) as result:
                m.main()
            self.assertEqual(result.exception.code, 4)

    @patch('managed.scanner_ready')
    @patch('managed.clam')
    def test_control_verdicts(self, scan, ready):
        for pair in [('clean','clean'), ('infected','infected'), ('clean','error')]:
            scan.side_effect = pair
            with self.assertRaises(ValueError):
                m.scanner_preflight('/socket')
        scan.side_effect = ['clean','infected']
        m.scanner_preflight('/socket')
        probe, endpoint = scan.call_args.args
        self.assertEqual(endpoint, '/socket')
        self.assertEqual(hashlib.sha256(probe).hexdigest(),
                         '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f')
        scan.reset_mock()
        ready.side_effect = ValueError()
        with self.assertRaises(ValueError):
            m.scanner_preflight('/socket')
        scan.assert_not_called()

    @patch('managed.API')
    @patch('managed.scanner_preflight')
    def test_health_check_needs_no_database_credentials(self, preflight, api):
        with patch('sys.argv',['managed.py','check-scanner','--socket','/socket']), \
                patch('managed.os.umask'), patch('builtins.print'):
            m.main()
        preflight.assert_called_once_with('/socket')
        api.assert_not_called()

    def test_readback_worker_limits(self):
        for workers in [0,5]:
            with self.assertRaises(ValueError):
                m.verify(self.db, 1, workers=workers)
        self.assertFalse(self.db.exists())

    def test_prevent_misdirected_credentials_before_network(self):
        project = 'a'*20
        user = dict(role='authenticated', iss=f'https://{project}.supabase.co/auth/v1',
                    sub=str(uuid4()), exp=int(m.time.time())+600)
        service = dict(role='service_role', ref=project, exp=user['exp'])
        def fixture(claims):
            payload = m.base64.urlsafe_b64encode(m.json.dumps(claims).encode()).decode().rstrip('=')
            return f'fixture.{payload}.fixture'
        for claims, scanner in [(user,False),(service,True)]:
            m.check_credential_scope(fixture(claims), project, scanner)
            for token, target, mode in [(fixture(claims), 'b'*20, scanner),
                                        (fixture(claims), project, not scanner),
                                        (fixture(dict(claims, exp=1)), project, scanner),
                                        ('invalid', project, scanner)]:
                with self.assertRaises(ValueError):
                    m.check_credential_scope(token, target, mode)
        with patch('managed.secret',return_value=fixture(user)), \
                patch.dict(os.environ, {'INTAKE_PUBLIC_KEY':fixture(service)}), \
                self.assertRaises(ValueError):
            m.API(project)

    def test_inconsistent_replays_never_write_or_publish(self):
        self.plan()
        version = str(uuid4())
        for changes in [dict(status='available', scan='pending'),
                        dict(status='available', scan='infected'),
                        dict(status='available', recorded=False),
                        dict(present=False), dict(recorded=False),
                        dict(scan='error', present=False), dict(attempts=4)]:
            api = Mock()
            record = dict(self.job, status='uploading', version=version,
                          scan='clean', attempts=1, present=True, recorded=True)
            api.rpc.return_value = dict(record, **changes)
            m.run(self.db, 1, lambda _: api)
            self.assertEqual(self.states()['proof.txt'], 'retry')
            api.request.assert_not_called()
            api.rpc.assert_called_once()

    def test_source_audit_is_local_read_only_and_counts_duplicates(self):
        (self.root/'copy.txt').write_bytes(b'proof')
        (self.root/'case.pdf').write_bytes(b'%PDF-1.4\n%%EOF')
        self.plan()
        original = self.db.read_bytes()
        with patch('managed.API', side_effect=AssertionError()):
            report = m.audit(self.db, 3)
            self.assertTrue(report['source_matches_plan'])
            self.assertEqual(report['source_bytes'], 24)
            self.assertEqual(report['repeated_content'], 1)
            self.assertFalse(m.audit(self.db, 2)['source_matches_plan'])
        self.assertEqual(self.db.read_bytes(), original)
        self.assertNotIn('proof', str(report))

    def test_source_audit_reports_each_class_of_drift_without_paths(self):
        (self.root/'other.txt').write_bytes(b'other')
        (self.root/'bad.pdf').write_bytes(b'bad')
        (self.root/'unknown.exe').write_bytes(b'file')
        self.plan()
        self.path.write_bytes(b'alter')
        (self.root/'other.txt').rename(self.root/'added.txt')
        report = m.audit(self.db, 4)
        self.assertFalse(report['source_matches_plan'])
        for field in ['added','missing','malformed','changed','excluded']:
            self.assertEqual(report[field], 1)
        self.assertNotIn('added.txt', str(report))
        self.assertEqual(self.states()['proof.txt'], 'queued')

    def test_browser_formats_require_scanner_after_format_validation(self):
        cases = {'image/jpeg': b'\xff\xd8\xff', 'image/png': b'\x89PNG\r\n\x1a\n',
                 'image/webp': b'RIFF1234WEBP', 'image/tiff': b'II*\0',
                 'application/rtf': b'{\\rtf1}', 'message/rfc822': b'From: example',
                 'application/msword': bytes.fromhex('d0cf11e0a1b11ae1')}
        for mime, part in m.OFFICE_PARTS.items():
            stream = m.io.BytesIO()
            with m.zipfile.ZipFile(stream, 'w') as archive:
                archive.writestr('[Content_Types].xml', '<Types/>')
                archive.writestr(part, '<test/>')
            cases[mime] = stream.getvalue()
            self.assertFalse(m.matches_format(stream.getvalue()[:-1], mime))
        for mime, data in cases.items():
            job = dict(mime=mime, size=len(data), digest=hashlib.sha256(data).hexdigest())
            scanner = Mock(return_value='infected')
            self.assertEqual(m.verdict(job, data, scanner), 'infected')
            scanner.assert_called_once_with(data)
            self.assertFalse(m.matches_format(b'\0bad', mime))
