from datetime import datetime, timezone

import pytest
from flask.testing import FlaskClient
from werkzeug.security import generate_password_hash

from app import create_app
from app.db import get_db


class CsrfTestClient(FlaskClient):
    def post(self, path, *args, **kwargs):
        headers = dict(kwargs.get("headers") or {})
        if path.startswith("/api/") and "X-CSRF-Token" not in headers:
            response = self.get("/api/auth/me")
            headers["X-CSRF-Token"] = response.get_json()["data"]["csrf_token"]
            kwargs["headers"] = headers
        return super().post(path, *args, **kwargs)


@pytest.fixture
def app(tmp_path):
    application = create_app({
        "TESTING": True,
        "SECRET_KEY": "test-only-secret",
        "DATABASE": str(tmp_path / "test.sqlite3"),
    })
    yield application


@pytest.fixture
def client(app):
    return CsrfTestClient(app, app.response_class)


@pytest.fixture
def raw_client(app):
    return app.test_client()


@pytest.fixture
def user_factory(app):
    def create_user(account="student_demo", role="student", password="CorrectHorse1!"):
        with app.app_context():
            db = get_db()
            cursor = db.execute(
                """
                INSERT INTO users
                    (account, password_hash, display_name, role, college, class_name, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    account,
                    generate_password_hash(password),
                    "示例学生" if role == "student" else "示例管理员",
                    role,
                    "示例学院" if role == "student" else None,
                    "软件工程示例班" if role == "student" else None,
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            db.commit()
            return cursor.lastrowid
    return create_user


def login(client, account="student_demo", password="CorrectHorse1!"):
    return client.post("/api/auth/login", json={"account": account, "password": password})
