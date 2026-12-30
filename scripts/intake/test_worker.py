import unittest
from unittest.mock import Mock, patch
from worker import consume


class Worker(unittest.TestCase):
    @patch("managed.scan_one")
    @patch("managed.scanner_preflight")
    def test_idle_then_work(self, check, scan):
        stop = Mock()
        stop.is_set.side_effect = [False] * 10 + [True]
        scan.side_effect = [None, None, "clean", None, "error"]
        consume(None, "/socket", stop, iter([0, 2, 6, 7, 69, 69]).__next__)
        self.assertEqual([c.args[0] for c in stop.wait.call_args_list], [2, 4, 2, 10])
        self.assertEqual(check.call_count, 2)

    @patch("managed.scan_one")
    @patch("managed.scanner_preflight", side_effect=ValueError)
    def test_no_claim_after_failed_control(self, check, scan):
        stop = Mock()
        stop.is_set.return_value = False
        with self.assertRaises(ValueError):
            consume(None, "/socket", stop)
        scan.assert_not_called()

    @patch("managed.scan_one")
    @patch("managed.scanner_preflight")
    def test_stop_during_preflight(self, check, scan):
        stop = Mock()
        stop.is_set.side_effect = [False, True]
        consume(None, "/socket", stop)
        scan.assert_not_called()
