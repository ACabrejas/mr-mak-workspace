"""Local-only runtime verification. Run with .cache/msgboard/venv/Scripts/python.exe -I."""

import json
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path

import httpx
from msgboard.client import Client

ROOT = Path(__file__).resolve().parents[1]
DAEMON = ROOT / "desktop/service/msgboard/daemon.py"


@contextmanager
def running(cmd, stop=False):
    with subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as child:
        try:
            port = json.loads(child.stdout.readline())["port"]
            yield f"http://127.0.0.1:{port}"
        finally:
            if stop:
                child.stdin.write(b"stop\n")
                child.stdin.flush()
            else:
                child.stdin.close()
            try:
                assert child.wait(timeout=10) == 0
                assert not child.stdout.read()
            except subprocess.TimeoutExpired:
                child.kill()  # Only this test's isolated child.
                raise


with tempfile.TemporaryDirectory(dir=ROOT / ".cache/msgboard") as data:
    cmd = [sys.executable, "-I", "-u", DAEMON, "--data-dir", data]
    with running(cmd, stop=True) as url:
        duplicate = subprocess.run(cmd, input=b"", capture_output=True, timeout=15)
        assert duplicate.returncode and b"Board already in use" in duplicate.stderr
        assert not duplicate.stdout
        assert "text/html" in httpx.get(url + "/embed", trust_env=False).raise_for_status().headers["content-type"]
        token = (Path(data) / "operator.token").read_text().strip()
        with Client(url, token) as board:
            board.me()
            channel = board.list_channels()[0]["id"]
            blob = board.upload(channel, b"example", filename="local.txt")["id"]
            board.post(channel, "Smoke test", attachments=[blob])
    with running(cmd) as url, Client(url, token) as board:
        assert board.download(blob) == b"example"

print("Passed dashboard, lock, login, attachment persistence, stop and EOF checks.")
