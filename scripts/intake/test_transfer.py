from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

import managed
from daemon_drill import LocalStorage


class Transfer(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        root = Path(folder.name).resolve()
        source = root / 'source'
        source.mkdir()
        for i in range(102):
            (source / f'{i}.txt').write_text('example')
        self.db = root / 'ledger'
        managed.plan(self.db, source, 'a'*20, str(uuid4()), str(uuid4()))
        self.api = LocalStorage()
        self.batches = []

    def drain(self, seconds):
        self.batches.append(len(self.api.pending))
        while self.api.pending:
            self.api.pending.popleft()['scan'] = 'clean'

    def run_transfer(self, wait):
        return managed.transfer(self.db, 102, lambda _: self.api, wait)

    def test_canary_batches_and_replay(self):
        self.assertEqual(self.run_transfer(self.drain)['verified'], 102)
        self.assertEqual(self.batches, [1,100,1])
        self.assertEqual(self.run_transfer(self.drain)['verified'], 102)
        self.assertEqual(len(self.api.objects), 102)

    def test_corrupt_canary_stops_batch(self):
        def corrupt(seconds):
            self.drain(seconds)
            self.api.objects[next(iter(self.api.objects))] = b'changed'
        with self.assertRaises(ValueError):
            self.run_transfer(corrupt)
        self.assertEqual(len(self.api.objects), 1)

    def test_stalled_scanner_stops_and_resumes(self):
        with self.assertRaises(ValueError):
            self.run_transfer(lambda _: None)
        self.assertEqual(len(self.api.objects), 1)
        self.assertEqual(self.run_transfer(self.drain)['verified'], 102)

    def test_infected_canary_blocks_queue(self):
        def block(seconds):
            self.api.pending.popleft()['scan'] = 'infected'
        with self.assertRaises(ValueError):
            self.run_transfer(block)
        self.assertEqual(len(self.api.objects), 1)

    def test_budget_counts_downloads_and_fails_before_connecting(self):
        report = managed.audit(self.db, 102)
        self.assertEqual(report["planned_download_bytes"], 205 * len(b'example'))
        def no_connection(_):
            self.fail('Over-budget plan must not make any API calls')
        with self.assertRaises(ValueError):
            managed.transfer(self.db, 102, no_connection, max_source_bytes=report['source_bytes'] - 1)
        result = managed.transfer(self.db, 102, lambda _: self.api, self.drain,
                                  max_source_bytes=report['source_bytes'])
        self.assertEqual(result['verified'], 102)
