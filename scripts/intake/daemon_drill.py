"""Exercise managed intake against synthetic Storage and temporary or installed clamd."""
from pathlib import Path
import argparse
from collections import deque
from uuid import uuid4
import json
import subprocess
import tempfile
import time

import managed
import worker


class LocalStorage:
    """In-memory API substitute for the drill only. No network credentials."""
    def __init__(self):
        self.rows = {}
        self.versions = {}
        self.objects = {}
        self.pending = deque()
        self.docs = {}

    def rpc(self, method, **args):
        if method == 'intake_prepare':
            item = args['_item']
            if item not in self.rows:
                doc = str(uuid4())
                path = '/'.join([args['_firm'], doc, item, args['_filename']])
                version = str(uuid4())
                self.versions[version] = item
                self.rows[item] = dict(path=path, version=version, mime='text/plain', status='uploading',
                                       digest=args['_digest'], size=args['_size'], present=False,
                                       recorded=False, scan='pending', attempts=0, lease=item)
                self.docs[item] = doc
            row = self.rows[item]
            row['present'] = managed.download_path(row['path']) in self.objects
            return row
        if method == 'record_document_version_checksum':
            row = self.rows[self.versions[args['_version_id']]]
            managed.require(row['digest'] == args['_content_sha256'] and not row['recorded'])
            row['recorded'] = True
            self.pending.append(row)
        elif method == 'intake_claim':
            return self.pending.popleft() if self.pending else None
        elif method == 'intake_finish':
            self.rows[args['_lease']]['scan'] = args['_verdict']
            return True
        elif method == 'finalize_document_version':
            row = self.rows[self.versions[args['_version_id']]]
            managed.require(row['scan'] == 'clean')
            row['status'] = 'available'
            return {'id': row['version'], 'status': row['status']}
        else:
            raise ValueError(method)

    def request(self, method, url, body=None, mime=None):
        if method == 'POST':
            key = url.replace('/object/', '/object/authenticated/', 1)
            managed.require(key not in self.objects)
            self.objects[key] = body
        elif url.startswith('/rest/v1/document_versions?'):
            version = url.split('&id=eq.')[1].split('&')[0]
            item = self.versions[version]
            row = self.rows[item]
            managed.require(row['status'] == 'available')
            return json.dumps([dict(document_id=self.docs[item], storage_path=row['path'],
                                    file_size=row['size'], content_sha256=row['digest'])])
        elif url.startswith('/rest/v1/documents?'):
            version = url.split('&current_version_id=eq.')[1].split('&')[0]
            item = self.versions[version]
            return json.dumps([{'id': self.docs[item]}])
        else:
            return self.objects[url]


def transfer(root, count, endpoint, supervised=False):
    source = root/'input'
    source.mkdir()
    for i in range(count):
        (source/f'{i}.txt').write_text(f'LegalOS synthetic stream {i}.')
    db = root/'ledger'
    managed.plan(db, source, 'a'*20, str(uuid4()), str(uuid4()))
    managed.require(managed.audit(db, count)["source_matches_plan"])
    api = LocalStorage()
    def factory(_):
        return api
    class Drain:
        def is_set(self):
            return not api.pending

        def wait(self, seconds):
            raise RuntimeError("Worker delayed during controlled drain")

    def consume_batch(_seconds):
        if supervised:
            worker.consume(api, endpoint, Drain())
        else:
            while api.pending:
                managed.require(managed.scan_one(api, endpoint) == 'clean')

    result = managed.transfer(db, count, factory, consume_batch)
    managed.require(len(api.objects) == count)
    managed.require(result == managed.verify(db, count, factory, workers=4))
    print(result)


def drill(count):
    marker = b'LegalOS isolated scanner validation marker 314159'
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        db = root / 'signatures'
        db.mkdir()
        (db/'marker.ndb').write_text(f'LegalOSTest:0:*:{marker.hex()}\n')
        endpoint = str(root/'socket')
        config = root/'clamd.conf'
        config.write_text(f"""Foreground yes
DatabaseDirectory {db}
LocalSocket {endpoint}
LocalSocketMode 600
TemporaryDirectory {root}
StreamMaxLength 52M
MaxFileSize 52M
MaxScanSize 128M
AlertExceedsMax yes
""")
        daemon = subprocess.Popen(['clamd', '--config-file', str(config)], stdout=subprocess.DEVNULL)
        try:
            for _ in range(200):
                if daemon.poll() is not None:
                    raise RuntimeError('Daemon startup failed')
                if Path(endpoint).exists():
                    break
                time.sleep(.05)
            def scan(data):
                return managed.clam(data, endpoint)
            if scan(marker) != 'infected' or scan(b'x'*65530+marker) != 'infected':
                raise RuntimeError('Marker missed')
            started = time.monotonic()
            transfer(root, count, endpoint)
            print(f'{count} synthetic streams cleared in {time.monotonic()-started:.2f}s, two markers detected')
        finally:
            daemon.terminate()
            daemon.wait(timeout=20)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--count', type=int, default=10)
    parser.add_argument('--socket', type=Path, help='Use a running clamd with fresh signatures')
    args = parser.parse_args()
    if not 1 <= args.count <= 15000:
        parser.error('count must be 1 to 15000')
    if args.socket is None:
        drill(args.count)
    else:
        if not args.socket.is_absolute():
            parser.error('use an absolute socket path')
        endpoint = str(args.socket)
        managed.scanner_preflight(endpoint)
        started = time.monotonic()
        with tempfile.TemporaryDirectory() as tmp:
            transfer(Path(tmp), args.count, endpoint, supervised=True)
        managed.scanner_preflight(endpoint)
        print(f'{args.count} streams verified with installed clamd and simulated Storage in '
              f'{time.monotonic()-started:.2f}s')
