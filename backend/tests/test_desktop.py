import json
from pathlib import Path
import secrets
import socket
import sqlite3
from urllib.request import ProxyHandler, build_opener

import pytest
from werkzeug.security import check_password_hash

from desktop.server import (
    LOOPBACK, DATA_FILE, DesktopServer, backup_database, create_owner,
    admin_ready, office_app, private_address, showcase_app,
)


def web_root(path):
    dist = path / "site"
    dist.mkdir()
    (dist / "index.html").write_text("<main>Leave Note</main>", encoding="utf-8")
    return dist


def test_installation_does_not_copy_development_passwords_or_use_a_shared_secret(tmp_path):
    site = web_root(tmp_path)
    home = tmp_path / "样本 01"
    app = office_app(home, site, [LOOPBACK])
    assert not admin_ready(app)
    with pytest.raises(RuntimeError):
        DesktopServer(app)
    with pytest.raises(ValueError):
        create_owner(app, "short")
    password = secrets.token_urlsafe(18)
    create_owner(app, password)
    assert admin_ready(app)
    reopened = office_app(home, site, [LOOPBACK])
    assert reopened.secret_key == app.secret_key
    assert admin_ready(reopened)
    with pytest.raises(ValueError):
        create_owner(reopened, "do-not-replace-existing")
    other = office_app(tmp_path / "other", site, [LOOPBACK])
    assert app.secret_key != other.secret_key
    assert not admin_ready(other)
    backup = backup_database(home)
    con = sqlite3.connect(backup)
    try:
        name, role, encoded = con.execute("SELECT account, role, password_hash FROM users").fetchone()
        assert (name, role) == ("admin", "admin")
        assert check_password_hash(encoded, password)
        assert password.encode() not in backup.read_bytes()
    finally:
        con.close()


def test_demo_has_only_readonly_assets_and_does_not_mount_business_routes(tmp_path):
    dist = web_root(tmp_path)
    (dist / "mecha").mkdir()
    (dist / "mecha" / "sample.glb").write_bytes(b"model")
    app = showcase_app(dist, dist)
    client = app.test_client()
    host = "http://127.0.0.1"
    assert client.get("/preview/student/requests/new", base_url=host).status_code == 200
    assert client.get("/mecha/sample.glb", base_url=host).data == b"model"
    assert client.get("/api/auth/me", base_url=host).json["data"]["user"] is None
    assert client.get("/api/admin/students", base_url=host).status_code == 404
    assert client.post("/api/auth/register", base_url=host).status_code == 405
    assert not (dist / DATA_FILE).exists()
    assert app.config.get("DATABASE") is None
    assert client.get("/", base_url="http://other.invalid").status_code == 400


def test_real_loopback_starts_and_stops_without_admin_privileges(tmp_path):
    site = web_root(tmp_path)
    app = office_app(tmp_path / "data", site, [LOOPBACK])
    create_owner(app, secrets.token_hex(12))
    web = build_opener(ProxyHandler({}))
    for _ in range(2):
        service = DesktopServer(app)
        try:
            assert service.shared is None
            with web.open(service.home + "api/health", timeout=4) as response:
                assert json.load(response)["data"]["database"] == "connected"
            with web.open(service.home + "student/requests/new", timeout=4) as response:
                assert b"Leave Note" in response.read()
                assert "default-src 'self'" in response.getheader("Content-Security-Policy")
        finally:
            service.close()
        assert not service.thread.is_alive()
        assert service.error is None
        with socket.socket() as closed:
            closed.settimeout(.3)
            assert closed.connect_ex((LOOPBACK, service.port)) != 0


def test_sharing_serves_both_addresses_and_stops_both(tmp_path, monkeypatch):
    # Exercise the actual dual-listener path without exposing data off the PC.
    second = "127.0.0.2"
    monkeypatch.setattr("desktop.server.lan_addresses", lambda: [second])
    monkeypatch.setattr("desktop.server.private_address", lambda value: value == second)
    site = web_root(tmp_path)
    app = office_app(tmp_path / "data", site, [LOOPBACK, second])
    create_owner(app, secrets.token_hex(12))
    web = build_opener(ProxyHandler({}))
    service = DesktopServer(app, lan=second)
    try:
        assert service.shared == f"http://{second}:{service.port}/"
        for url in (service.home, service.shared):
            with web.open(url + "api/health", timeout=4) as response:
                assert json.load(response)["data"]["database"] == "connected"
            with web.open(url + "login", timeout=4) as response:
                assert b"Leave Note" in response.read()
    finally:
        service.close()
    assert not service.thread.is_alive()
    assert service.error is None
    for host in (LOOPBACK, second):
        with socket.socket() as closed:
            closed.settimeout(.3)
            assert closed.connect_ex((host, service.port)) != 0


def test_exhibit_cannot_be_shared_and_public_interfaces_are_refused(tmp_path, monkeypatch):
    dist = web_root(tmp_path)
    app = showcase_app(dist, dist)
    monkeypatch.setattr("desktop.server.lan_addresses",lambda: ["192.168.1.50"])
    for blocked in ("0.0.0.0","::","localhost","127.0.0.1","8.8.8.8","172.32.1.1","169.254.10.1"):
        assert not private_address(blocked)
        with pytest.raises(ValueError):
            DesktopServer(app, blocked)
    for address in ("192.168.1.50","10.56.2.2","172.30.2.1"):
        assert private_address(address)
        with pytest.raises(ValueError):
            DesktopServer(app, address)
