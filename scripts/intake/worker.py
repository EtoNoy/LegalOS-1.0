"""Supervised quarantine consumer. No uploader credentials or release capability required."""
import argparse
import os
import signal
import threading
import time

import managed


def consume(api, endpoint, stop, clock=time.monotonic):
    checked = None
    idle = 2
    processed = 0
    while not stop.is_set():
        if checked is None or clock() - checked >= 60:
            managed.scanner_preflight(endpoint)
            checked = clock()
            print(f"scanner ready; completed={processed}", flush=True)
        if stop.is_set():
            break
        outcome = managed.scan_one(api, endpoint)
        if outcome is None:
            stop.wait(idle)
            idle = min(30, idle * 2)
            continue
        processed += 1
        idle = 2
        if outcome != "clean":
            print("Upload held. Check quarantine health.", flush=True)
        if outcome == "error":
            # Avoid spending more leases on a broken daemon.
            checked = None
            stop.wait(10)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--socket", required=True)
    parser.add_argument("--project", required=True)
    args = parser.parse_args()
    managed.require(os.path.isabs(args.socket) and not os.getenv("INTAKE_USER_FILE"))
    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    consume(managed.API(args.project, True), args.socket, stop)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("Scanner stopped. Check credentials, signatures, socket and connectivity.") from None
