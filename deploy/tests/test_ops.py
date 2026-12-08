import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import unittest
from unittest.mock import MagicMock, patch

spec = importlib.util.spec_from_file_location("ops", Path(__file__).parents[1] / "ops.py")
ops = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)


class OperationsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.state = Path(self.temp.name)
        self.env = patch.dict(os.environ, {
            "OPS_STATE_DIR": self.temp.name, "HEALTH_URL": "https://exam.invalid/api/health",
            "ALERT_WEBHOOK_URL": "https://alerts.invalid/hook", "COMPOSE_ENV_FILE": "/private/compose.env",
            "AGE_RECIPIENT": "age1public", "BACKUP_S3_URI": "s3://backups/exam"})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.addCleanup(self.temp.cleanup)

    def response(self, body):
        response = MagicMock()
        response.__enter__.return_value = response
        response.status = 200
        response.read.return_value = json.dumps(body).encode()
        return response

    @patch.object(ops, "disk_space_failures", return_value=[])
    @patch.object(ops, "notify")
    @patch.object(ops.urllib.request, "urlopen")
    def test_health_failure_missing_backup_and_recovery(self, request, notify, disk_check):
        request.return_value = self.response({"status": "error"})
        self.assertFalse(ops.monitor())
        self.assertIn("health check failed", notify.call_args.args[0])
        self.assertIn("No successful backup", notify.call_args.args[0])
        ops.monitor()
        self.assertEqual(notify.call_count, 1)  # deduplicate for an hour
        (self.state / "backup-success").write_text(str(time.time()))
        request.return_value = self.response({"status": "ok"})
        self.assertTrue(ops.monitor())
        self.assertIn("recovered", notify.call_args.args[0])

    @patch.object(ops, "disk_space_failures", return_value=[])
    @patch.object(ops, "notify", side_effect=RuntimeError("receiver down"))
    @patch.object(ops.urllib.request, "urlopen", side_effect=OSError("offline"))
    def test_failed_alert_does_not_suppress_retry(self, request, notify, disk_check):
        with self.assertRaises(RuntimeError):
            ops.monitor()
        self.assertFalse((self.state / "alert-state.json").exists())

    @patch.object(ops, "disk_space_failures", return_value=[])
    @patch.object(ops, "notify")
    @patch.object(ops.urllib.request, "urlopen")
    def test_stale_backup(self, request, notify, disk_check):
        request.return_value = self.response({"status": "ok"})
        (self.state / "backup-success").write_text(str(time.time() - 31 * 3600))
        self.assertFalse(ops.monitor())
        self.assertIn("30 hours", notify.call_args.args[0])

    @patch.object(ops, "disk_space_failures", return_value=[
        "Operations state or Docker data filesystem below 2 GiB"])
    @patch.object(ops, "notify")
    @patch.object(ops.urllib.request, "urlopen")
    def test_low_docker_storage_is_reported(self, request, notify, disk_check):
        request.return_value = self.response({"status": "ok"})
        (self.state / "backup-success").write_text(str(time.time()))
        self.assertFalse(ops.monitor())
        self.assertIn("Docker data filesystem below 2 GiB", notify.call_args.args[0])

    @patch.object(ops.subprocess, "run")
    @patch.object(ops.shutil, "disk_usage")
    def test_disk_check_includes_docker_data_root(self, disk_usage, run):
        docker_root = self.state / "docker-data"
        docker_root.mkdir()
        run.return_value.stdout = str(docker_root)
        disk_usage.side_effect = [
            type("Usage", (), {"free": 3 * 1024**3})(),
            type("Usage", (), {"free": 1 * 1024**3})(),
        ]
        failures = ops.disk_space_failures(self.state)
        self.assertEqual(len(failures), 1)
        self.assertIn("filesystem below 2 GiB", failures[0])
        run.assert_called_once_with(
            ["docker", "info", "--format", "{{.DockerRootDir}}"],
            check=True, capture_output=True, text=True, timeout=15)
        self.assertEqual(disk_usage.call_count, 2)

    @patch.object(ops.subprocess, "run", side_effect=FileNotFoundError("docker missing"))
    @patch.object(ops.shutil, "disk_usage")
    def test_disk_check_fails_closed_when_docker_root_is_unknown(self, disk_usage, run):
        disk_usage.return_value.free = 3 * 1024**3
        failures = ops.disk_space_failures(self.state)
        self.assertIn("Docker storage path could not be checked", failures)
        self.assertEqual(disk_usage.call_count, 1)

    @patch.object(ops, "disk_space_failures", return_value=[])
    @patch.object(ops, "notify")
    @patch.object(ops.urllib.request, "urlopen")
    def test_non_finite_backup_timestamp_is_rejected(self, request, notify, disk_check):
        request.return_value = self.response({"status": "ok"})
        (self.state / "backup-success").write_text("nan")

        self.assertFalse(ops.monitor())
        notify.assert_called_once_with("Online exam: No successful backup recorded")

    def test_backup_success_marker_write_is_atomic_and_preserves_previous_value(self):
        marker = self.state / "backup-success"
        marker.write_text("123")
        dump = MagicMock()
        dump.wait.return_value = 0
        dump.poll.return_value = 0

        def run(args, **kwargs):
            if args[0] == "age":
                Path(args[-1]).write_bytes(b"encrypted")
                return subprocess.CompletedProcess(args, 0)
            if args[:3] == ["aws", "s3", "cp"]:
                return subprocess.CompletedProcess(args, 0)
            raise AssertionError(f"Unexpected subprocess: {args}")

        with patch.object(ops.subprocess, "Popen", return_value=dump):
            with patch.object(ops.subprocess, "run", side_effect=run):
                with patch.object(ops.os, "replace", side_effect=OSError("disk error")):
                    with self.assertRaises(OSError):
                        ops.backup()

        self.assertEqual(marker.read_text(), "123")
        self.assertEqual(list(self.state.glob(".backup-success.*.tmp")), [])

    def test_backup_service_timeout_covers_sequential_stage_limits(self):
        unit = (
            Path(__file__).parents[1] / "systemd" / "online-exam-backup.service"
        ).read_text()
        self.assertIn("TimeoutStartSec=3h", unit.splitlines())

    def test_backup_and_monitor_services_require_docker(self):
        systemd_dir = Path(__file__).parents[1] / "systemd"
        for name in (
            "online-exam-backup.service",
            "online-exam-monitor.service",
        ):
            with self.subTest(unit=name):
                lines = (systemd_dir / name).read_text().splitlines()
                directives = {
                    key: value.split()
                    for line in lines
                    if "=" in line and not line.lstrip().startswith("#")
                    for key, value in [line.split("=", 1)]
                }
                self.assertIn("docker.service", directives.get("After", []))
                self.assertIn("docker.service", directives.get("Wants", []))

    @patch.object(ops, "disk_space_failures", return_value=[])
    @patch.object(ops, "notify")
    @patch.object(ops.urllib.request, "urlopen")
    def test_corrupt_alert_state_does_not_suppress_alert(self, request, notify, disk_check):
        request.return_value = self.response({"status": "error"})
        (self.state / "backup-success").write_text(str(time.time()))
        previous = self.state / "alert-state.json"
        previous.write_text("[]")  # Valid JSON, but not the object the monitor expects.

        self.assertFalse(ops.monitor())
        notify.assert_called_once_with("Online exam: API health check failed")
        saved = json.loads(previous.read_text())
        self.assertEqual(saved["message"], "API health check failed")
        self.assertIsInstance(saved["sent"], (int, float))
        self.assertEqual(list(self.state.glob(".alert-state.json.*.tmp")), [])

    def test_alert_state_write_keeps_previous_file_when_atomic_replace_fails(self):
        previous = self.state / "alert-state.json"
        previous.write_text('{"message":"previous","sent":123}')

        with patch.object(ops.os, "replace", side_effect=OSError("disk error")):
            with self.assertRaises(OSError):
                ops.write_json_atomic(previous, {"message": "new", "sent": 456})

        self.assertEqual(json.loads(previous.read_text()), {"message": "previous", "sent": 123})
        self.assertEqual(list(self.state.glob(".alert-state.json.*.tmp")), [])

    def test_dump_failure_never_uploads_or_marks_success(self):
        dump = MagicMock()
        dump.wait.return_value = 1
        dump.poll.return_value = 1
        with patch.object(ops.subprocess, "Popen", return_value=dump), patch.object(ops.subprocess, "run") as run:
            run.return_value.returncode = 0
            with self.assertRaises(RuntimeError):
                ops.backup()
            self.assertEqual(run.call_count, 1)
            self.assertFalse((self.state / "backup-success").exists())

    def test_upload_failure_preserves_previous_success_marker(self):
        marker = self.state / "backup-success"
        marker.write_text("123")
        dump = MagicMock()
        dump.wait.return_value = 0
        dump.poll.return_value = 0

        def run(args, **kwargs):
            if args[0] == "age":
                Path(args[-1]).write_bytes(b"encrypted")
                return subprocess.CompletedProcess(args, 0)
            raise subprocess.CalledProcessError(1, args)

        with patch.object(ops.subprocess, "Popen", return_value=dump), patch.object(ops.subprocess, "run", side_effect=run):
            with self.assertRaises(subprocess.CalledProcessError):
                ops.backup()
        self.assertEqual(marker.read_text(), "123")
        self.assertFalse(list(self.state.glob("backup-*/*")))


if __name__ == "__main__":
    unittest.main()
