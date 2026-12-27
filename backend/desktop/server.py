"""Local application modes. Demo never registers the business API or opens the database."""

import contextlib
from datetime import datetime, timezone
from ipaddress import ip_address, ip_network
import logging
import os
from pathlib import Path
import secrets
import socket
import sqlite3
import threading

from flask import Flask, jsonify, send_from_directory
from waitress import create_server, wasyncore
from werkzeug.security import generate_password_hash

from app import create_app, frontend, security
from app.db import get_db


LOOPBACK = "127.0.0.1"
PRIVATE_RANGES = tuple(map(ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
DATA_FILE = "leave-system.sqlite3"
LOG = logging.getLogger("leave-note")


def private_address(value):
    try:
        addr = ip_address(value)
    except ValueError:
        return False
    return any(addr in net for net in PRIVATE_RANGES)


def lan_addresses():
    """Enumerate local IPv4 addresses, without contacting external services."""
    try:
        addresses = socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)
    except OSError:
        return []
    return sorted({item[4][0] for item in addresses if private_address(item[4][0])})


def data_home():
    return Path(os.environ.get("LOCALAPPDATA", Path.home())) / "LeaveNote"


def ensure_secret(folder):
    target = folder / "session.key"
    try:
        with target.open("x", encoding="ascii") as handle:
            handle.write(secrets.token_urlsafe(48))
    except FileExistsError:
        pass
    secret = target.read_text(encoding="ascii").strip()
    if len(secret) < 40:
        raise RuntimeError("会话密钥文件不完整，请先关闭其他启动器并检查数据目录。")
    return secret


def office_app(folder, dist, hosts):
    folder = Path(folder).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    return create_app({
        "SECRET_KEY": ensure_secret(folder),
        "DATABASE": str(folder / DATA_FILE),
        "FRONTEND_DIST": str(Path(dist).resolve()),
        "PRODUCTION": True,
        "SESSION_COOKIE_NAME": "leave_note_desktop",
        "SESSION_COOKIE_SECURE": False,
        "TRUSTED_HOSTS": list(hosts),
        "MAX_CONTENT_LENGTH": 256 * 1024,
    }, instance_path=str(folder))


def admin_ready(app):
    with app.app_context():
        return get_db().execute("SELECT 1 FROM users WHERE role='admin' LIMIT 1").fetchone() is not None


def create_owner(app, password):
    # Only the local native launcher can call this function. There is no HTTP
    # setup endpoint, including when the operator later selects LAN sharing.
    if not isinstance(password, str) or not 10 <= len(password) <= 128 or not password.strip():
        raise ValueError("管理员密码需为 10–128 位，不能全部为空格。")
    encoded = generate_password_hash(password)
    with app.app_context():
        db = get_db()
        with db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM users WHERE role='admin' LIMIT 1").fetchone():
                raise ValueError("已有管理员，无法重复初始化。")
            db.execute(
                "INSERT INTO users (account, password_hash, display_name, role, created_at) "
                "VALUES ('admin', ?, '管理员', 'admin', ?)",
                (encoded, datetime.now(timezone.utc).isoformat()),
            )


def backup_database(folder):
    folder = Path(folder)
    source = folder / DATA_FILE
    if not source.is_file():
        raise ValueError("尚未建立本机数据库。")
    backups = folder / "backups"
    backups.mkdir(exist_ok=True)
    dest = backups / datetime.now().strftime("leave-%Y%m%d-%H%M%S-%f.sqlite3")
    pending = dest.with_suffix(".partial")
    with contextlib.closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as db:
        with contextlib.closing(sqlite3.connect(pending)) as copy:
            db.backup(copy)
            if copy.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or copy.execute("PRAGMA foreign_key_check").fetchone():
                raise RuntimeError("备份未通过完整性检查。")
    pending.replace(dest)
    return dest


def showcase_app(dist, public):
    app = Flask("leave-note-exhibit", static_folder=None)
    app.config.update(PRODUCTION=True, FRONTEND_DIST=str(Path(dist).resolve()),
                      TRUSTED_HOSTS=[LOOPBACK], MAX_CONTENT_LENGTH=0)
    security.init_app(app)

    @app.get("/api/auth/me")
    def anonymous():
        return jsonify({"ok": True, "data": {"user": None}})

    @app.get("/mecha/<path:file>")
    @app.get("/orbit/<path:file>")
    def models(file):
        # Only the named public asset collections are mounted in this mode.
        from flask import request
        directory = "mecha" if request.path.startswith("/mecha/") else "orbit"
        return send_from_directory(Path(public) / directory, file)

    @app.get("/favicon.svg")
    @app.get("/orbit-pilot.glb")
    @app.get("/cable-bundle.svg")
    def icon():
        from flask import request
        return send_from_directory(public, request.path.lstrip("/"))

    app.register_blueprint(frontend.bp)
    return app


class DesktopServer:
    """Prebind the exact interface(s). Stop the Worker and the IO loop on exit."""

    def __init__(self, app, lan=None, port=0):
        if lan and (not private_address(lan) or lan not in lan_addresses()):
            raise ValueError("请选择当前电脑的局域网 IPv4 地址。")
        if lan and not (app.config.get("DATABASE") and lan in app.config.get("TRUSTED_HOSTS", ())):
            raise ValueError("演示模式仅限本机使用。")
        if app.config.get("DATABASE") and not admin_ready(app):
            raise RuntimeError("使用正式模式前请先设置管理员密码。")
        if not (Path(app.config["FRONTEND_DIST"]) / "index.html").is_file():
            raise FileNotFoundError("页面文件不完整。请完整解压程序包后重试。")
        self._map = {}
        self.stopped = threading.Event()
        self.error = None
        # Bind explicit sockets to prevent fallback to all interfaces when an
        # adapter is disconnected or a requested port is already occupied.
        with contextlib.ExitStack() as stack:
            sockets = []
            for host in ([LOOPBACK, lan] if lan else [LOOPBACK]):
                sock = stack.enter_context(socket.socket(socket.AF_INET, socket.SOCK_STREAM))
                if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                    sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
                sock.bind((host, port))
                port = sock.getsockname()[1]
                sockets.append(sock)
            self._server = create_server(
                app, sockets=sockets, map=self._map, threads=6, channel_timeout=55,
                max_request_body_size=262144, expose_tracebacks=False, ident="LeaveNote",
            )
            stack.pop_all()
        self.port = port
        self.home = f"http://{LOOPBACK}:{port}/"
        self.shared = f"http://{lan}:{port}/" if lan else None
        self.thread = threading.Thread(target=self._loop, name="LeaveNote", daemon=True)
        self.thread.start()

    def _loop(self):
        try:
            while not self.stopped.is_set() and self._map:
                wasyncore.loop(timeout=.15, map=self._map, count=1)
        except Exception as exc:
            self.error = exc
            LOG.exception("The local service stopped unexpectedly.")
        finally:
            self.stopped.set()
            self._server.task_dispatcher.shutdown(timeout=5)
            wasyncore.close_all(self._map, ignore_all=True)

    def close(self):
        self.stopped.set()
        self.thread.join(timeout=7)
