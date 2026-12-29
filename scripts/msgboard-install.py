"""Install a pinned upstream archive with two Windows fixes in the private venv."""

import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

REVISION = "5180cfec173cfc3224d4461b9f18e0fe63bf0295"
REPO = "https://github.com/huggingface/msgboard.git"
SCRIPTS = Path(__file__).resolve().parent
RUNTIME = SCRIPTS.parent / ".cache" / "msgboard"


def install(git):
    if sys.version_info[:2] != (3, 11) or Path(sys.prefix) != RUNTIME / "venv":
        raise SystemExit("Run scripts/setup-msgboard.ps1 with the managed Python 3.11 environment.")
    source = RUNTIME / "src"
    if not (source / ".git").exists():
        subprocess.run([git, "init", "--quiet", source], check=True)
    repo = [git, "-C", source]
    if subprocess.run([*repo, "cat-file", "-e", REVISION], stderr=subprocess.DEVNULL).returncode:
        subprocess.run([*repo, "fetch", "--depth=1", REPO, REVISION], check=True)
    with tempfile.TemporaryDirectory(dir=RUNTIME) as tmp:
        # Never build from the mutable checkout or patch the user's working tree.
        archive = Path(tmp) / "msgboard.zip"
        subprocess.run([*repo, "-c", "core.autocrlf=false", "archive", "--format=zip",
                        "-o", archive, REVISION], check=True)
        stage = Path(tmp) / "source"
        with zipfile.ZipFile(archive) as src:
            src.extractall(stage)
        subprocess.run([git, "init", "--quiet", stage], check=True)
        patch = (SCRIPTS / "msgboard-windows.patch").read_text(encoding="utf-8")
        subprocess.run([git, "-C", stage, "apply"], input=patch.encode(), check=True)
        pip = [sys.executable, "-I", "-m", "pip", "--disable-pip-version-check", "--no-input"]
        subprocess.run([*pip, "install", "-r", SCRIPTS / "msgboard-requirements.txt", stage], check=True)
        subprocess.run([*pip, "check"], check=True)
    from msgboard.server import Board  # noqa: F401 - smoke-test the installed Windows wheel
    print(f"Installed msgboard {REVISION} in {sys.prefix}")


if __name__ == "__main__":
    install(sys.argv[1])
