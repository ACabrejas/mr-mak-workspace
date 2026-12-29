"""One local board. Stdout is the ready protocol, stdin is its lifetime lease."""

import argparse
import contextlib
import io
import json
import os
import sys
import threading
from pathlib import Path

import uvicorn
from filelock import FileLock, Timeout
from msgboard.cli import cmd_init
from msgboard.server import AlreadyRunning, Board, create_app


class LocalServer(uvicorn.Server):
    def __init__(self, board):
        self.board = board
        super().__init__(uvicorn.Config(
            create_app(board), host="127.0.0.1", port=0, log_level="warning",
            access_log=False, proxy_headers=False, ws="none", server_header=False,
            timeout_graceful_shutdown=5,
        ))

    def handle_exit(self, sig, frame):
        self.board.begin_shutdown()
        super().handle_exit(sig, frame)

    def watch_parent(self):
        try:
            # Avoid holding Python's buffered reader lock during a signal shutdown.
            pipe = sys.stdin.fileno()
            tail = b""
            while chunk := os.read(pipe, 64):
                *lines, tail = (tail + chunk).split(b"\n")
                if any(line.strip() == b"stop" for line in lines):
                    break
                tail = tail[-64:]
        except OSError:
            pass  # Broken pipe when the Workspace exits unexpectedly.
        self.board.begin_shutdown()
        self.should_exit = True

    async def startup(self, sockets=None):
        await super().startup(sockets=sockets)
        if self.started:
            threading.Thread(target=self.watch_parent, daemon=True).start()
            port = self.servers[0].sockets[0].getsockname()[1]
            print(json.dumps({"port": port}), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir", type=Path, required=True)
    args = parser.parse_args()
    args.data_dir.mkdir(parents=True, exist_ok=True)
    args.default_channels = True
    try:
        # Serialize first-run schema/token creation before Board takes server.lock.
        with FileLock(args.data_dir / "init.lock", timeout=0):
            token = args.data_dir / "operator.token"
            if not token.exists():
                with contextlib.redirect_stdout(io.StringIO()):
                    if cmd_init(args) or not token.is_file():
                        raise SystemExit("Board initialization failed or operator token missing.")
            board = Board(args.data_dir)
    except (Timeout, AlreadyRunning):
        raise SystemExit("Board already in use.")
    try:
        LocalServer(board).run()
    finally:
        board.close()


if __name__ == "__main__":
    main()
