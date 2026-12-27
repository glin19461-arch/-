"""Build a self-contained x64 application with no user data or .env files."""

from datetime import datetime
import hashlib
from importlib import metadata
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "frontend"
API = ROOT / "backend"
RUN = ROOT / ".run"
OUT = ROOT / "artifacts" / "release"
BINARY = "LeaveNote"
DEPS = ["Flask", "blinker", "click", "itsdangerous", "Jinja2", "MarkupSafe",
        "python-dotenv", "waitress", "Werkzeug", "pyinstaller"]


def build_pages(target):
    for name, mode in (("office", "production"), ("demo", "showcase")):
        subprocess.run([
            "node", "node_modules/vite/bin/vite.js", "build",
            "--mode", mode, "--outDir", str(target / name),
        ], cwd=WEB, check=True)
        if not (target / name / "index.html").is_file():
            raise RuntimeError("Missing launcher assets")
    shutil.copyfile(API / "desktop/leave.ico", target / "leave.ico")


def notices(folder):
    folder.mkdir()
    for name in ("vue", "vue-router", "lucide-vue-next", "three"):
        shutil.copyfile(WEB / "node_modules" / name / "LICENSE", folder / f"{name}.txt")
    for name in ("ASSETS.md", "MIT.txt", "credit.txt"):
        shutil.copyfile(WEB / "public/mecha" / name, folder / ("MECHAIDOLL-" + name))
    python = Path(sys.base_prefix)
    shutil.copyfile(python / "LICENSE.txt", folder / "Python.txt")
    for path in (python / "tcl").glob("*/license.terms"):
        shutil.copyfile(path, folder / (path.parent.name + ".txt"))
    for name in DEPS:
        package = metadata.distribution(name)
        for entry in package.files:
            if entry.name.lower().startswith(("license", "copying", "notice")):
                shutil.copyfile(package.locate_file(entry), folder / f"{name}-{entry.name}.txt")


def archive(folder):
    OUT.mkdir(parents=True, exist_ok=True)
    name = f"LeaveNote-PC-Win64-{datetime.now():%Y%m%d-%H%M%S}.zip"
    path = OUT / name
    with zipfile.ZipFile(path, "x", zipfile.ZIP_DEFLATED, compresslevel=7) as bundle:
        for item in sorted(folder.rglob("*")):
            if not item.is_file():
                continue
            rel = item.relative_to(folder)
            if (item.name.startswith(".env") or item.suffix.lower() in {".db", ".sqlite", ".sqlite3", ".key", ".log"}
                    or any(part in rel.parts for part in ("instance", ".run", ".git", "backups", "node_modules"))):
                raise RuntimeError(f"Unexpected user or development file: {rel}")
            bundle.write(item, Path(BINARY) / rel)
    with zipfile.ZipFile(path) as bundle:
        if bundle.testzip() is not None:
            raise RuntimeError("Invalid release archive")
    with path.open("rb") as handle:
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    path.with_suffix(".sha256").write_text(f"{digest}  {name}\n", encoding="ascii")
    print(f"Release {path} ({path.stat().st_size:,} bytes)")
    print("SHA256", digest)


def main():
    if sys.platform != "win32" or sys.maxsize < 2**32:
        raise SystemExit("Use a 64-bit Python installation on Windows.")
    RUN.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="win64-build-", dir=RUN) as tmp:
        stage = Path(tmp)
        pages = stage / "pages"
        build_pages(pages)
        data = {
            API / "app/schema.sql": "app",
            pages / "leave.ico": ".",
            pages / "office": "office",
            pages / "demo/index.html": "demo",
            pages / "demo/assets": "demo/assets",
        }
        # Only collect named resources. The app database, local environment
        # and any screenshots in the workspace never enter this directory.
        command = [
            sys.executable, "-m", "PyInstaller", "--windowed", "--onedir", "--noupx",
            "--name", BINARY, "--log-level", "WARN", "--paths", str(API),
            "--icon", str(pages / "leave.ico"), "--specpath", str(stage),
            "--workpath", str(stage / "work"), "--distpath", str(stage / "output"),
        ]
        for source, destination in data.items():
            command += ["--add-data", str(source) + os.pathsep + destination]
        subprocess.run(command + [str(API / "desktop/launcher.py")], cwd=stage, check=True)
        app = stage / "output" / BINARY
        if not (app / f"{BINARY}.exe").is_file():
            raise RuntimeError("Missing desktop launcher")
        instructions = (ROOT / "docs/pc-quickstart.txt").read_text(encoding="utf-8")
        (app / "先读我.txt").write_text(instructions, encoding="utf-8-sig")
        notices(app / "licenses")
        subprocess.run([str(app / "LeaveNote.exe"), "--self-test"], cwd=app, check=True, timeout=60)
        print("Desktop modes and bundled assets OK")
        archive(app)


if __name__ == "__main__":
    main()
