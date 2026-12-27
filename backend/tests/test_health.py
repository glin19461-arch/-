import pytest

from app import create_app


def test_health_check_connects_to_sqlite(tmp_path):
    database = tmp_path / "health.sqlite3"
    app = create_app({
        "TESTING": True,
        "SECRET_KEY": "test-only-secret",
        "DATABASE": str(database),
    })

    response = app.test_client().get("/api/health")

    assert response.status_code == 200
    assert response.get_json() == {
        "ok": True,
        "data": {
            "service": "leave-system-api",
            "database": "connected",
        },
    }
    assert database.is_file()


def test_application_requires_a_session_secret(tmp_path, monkeypatch):
    monkeypatch.delenv("LEAVE_SYSTEM_SECRET_KEY", raising=False)

    with pytest.raises(RuntimeError, match="LEAVE_SYSTEM_SECRET_KEY"):
        create_app({
            "TESTING": True,
            "SECRET_KEY": None,
            "DATABASE": str(tmp_path / "no-secret.sqlite3"),
        })
