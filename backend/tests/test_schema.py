import sqlite3

from flask import current_app
from werkzeug.security import check_password_hash

from app.db import get_db, init_db


def test_seed_command_creates_only_hashed_local_accounts(app, monkeypatch):
    monkeypatch.setenv("LEAVE_SYSTEM_STUDENT_PASSWORD", "StudentTest1!")
    monkeypatch.setenv("LEAVE_SYSTEM_ADMIN_PASSWORD", "AdminTest1!")

    result = app.test_cli_runner().invoke(args=["seed-demo"])
    assert result.exit_code == 0, result.output

    with app.app_context():
        users = get_db().execute("SELECT * FROM users ORDER BY role").fetchall()
        assert [user["role"] for user in users] == ["admin", "student"]
        assert all(not user["password_hash"].endswith("Test1!") for user in users)
        student = next(user for user in users if user["role"] == "student")
        assert check_password_hash(student["password_hash"], "StudentTest1!")
        assert "password" not in dict(student) or "password_hash" in dict(student)

    repeated = app.test_cli_runner().invoke(args=["seed-demo"])
    assert repeated.exit_code == 0, repeated.output
    with app.app_context():
        assert get_db().execute("SELECT COUNT(*) FROM users").fetchone()[0] == 2


def test_schema_rejects_invalid_roles_statuses_and_times(app, user_factory):
    student_id = user_factory()
    with app.app_context():
        db = get_db()
        with pytest_raises_integrity_error():
            db.execute(
                "INSERT INTO users (account, password_hash, display_name, role, created_at) VALUES (?, ?, ?, ?, ?)",
                ("other", "hash", "其他", "teacher", "2026-11-05T00:00:00+00:00"),
            )
        with pytest_raises_integrity_error():
            db.execute(
                """
                INSERT INTO leave_requests
                    (student_id, reason, start_at, end_at, submit_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (student_id, "时间倒置", "2026-11-06T10:00", "2026-11-06T09:00",
                 "2026-11-05T10:00", "2026-11-05T10:00", "2026-11-05T10:00"),
            )


def test_init_db_migrates_old_reason_constraint_without_losing_requests(app, user_factory):
    student_id = user_factory()
    with app.app_context():
        db = get_db()
        db.execute("DROP TABLE leave_requests")
        with current_app.open_resource("schema.sql", mode="r", encoding="utf-8") as schema:
            old_schema = schema.read().replace("BETWEEN 5 AND 500", "BETWEEN 10 AND 1000")
        db.executescript(old_schema)
        db.execute(
            """
            INSERT INTO leave_requests
                (student_id, reason, start_at, end_at, submit_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (student_id, "保留这条旧申请的内容", "2026-11-10T09:00", "2026-11-10T18:00",
             "2026-11-05T10:00", "2026-11-05T10:00", "2026-11-05T10:00"),
        )
        db.commit()

        init_db()

        assert db.execute("SELECT COUNT(*) FROM leave_requests").fetchone()[0] == 1
        db.execute(
            """
            INSERT INTO leave_requests
                (student_id, reason, start_at, end_at, submit_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (student_id, "校外就医吗", "2026-11-11T09:00", "2026-11-11T18:00",
             "2026-11-05T10:00", "2026-11-05T10:00", "2026-11-05T10:00"),
        )
        with pytest_raises_integrity_error():
            db.execute(
                """
                INSERT INTO leave_requests
                    (student_id, reason, start_at, end_at, submit_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (student_id, "四字节由", "2026-11-11T09:00", "2026-11-11T18:00",
                 "2026-11-05T10:00", "2026-11-05T10:00", "2026-11-05T10:00"),
            )


def pytest_raises_integrity_error():
    import pytest
    return pytest.raises(sqlite3.IntegrityError)
