from conftest import login


def add_protected_routes(app):
    from flask import jsonify
    from app.auth import role_required

    @app.get("/test/student-only")
    @role_required("student")
    def student_only():
        return jsonify({"ok": True})

    @app.get("/test/admin-only")
    @role_required("admin")
    def admin_only():
        return jsonify({"ok": True})


def test_role_guard_rejects_anonymous_and_wrong_role(app, client, user_factory):
    add_protected_routes(app)
    assert client.get("/test/admin-only").status_code == 401

    user_factory()
    login(client)
    forbidden = client.get("/test/admin-only")
    assert forbidden.status_code == 403
    assert forbidden.get_json()["error"]["code"] == "forbidden"
    assert client.get("/test/student-only").status_code == 200

    client.post("/api/auth/logout")
    user_factory(account="admin", role="admin", password="AdminTest1!")
    login(client, account="admin", password="AdminTest1!")
    assert client.get("/test/admin-only").status_code == 200
    assert client.get("/test/student-only").status_code == 403


def test_student_ownership_is_enforced_in_service_query(app, user_factory):
    from app.services.requests import get_owned_request
    from app.db import get_db

    student_id = user_factory()
    other_id = user_factory(account="other-student")
    with app.app_context():
        db = get_db()
        cursor = db.execute(
            """
            INSERT INTO leave_requests
                (student_id, reason, start_at, end_at, submit_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (student_id, "因家庭事务需要请假回家", "2026-11-06T09:00", "2026-11-06T18:00",
             "2026-11-05T10:00", "2026-11-05T10:00", "2026-11-05T10:00"),
        )
        db.commit()
        request_id = cursor.lastrowid

        assert get_owned_request(request_id, student_id)["student_id"] == student_id
        assert get_owned_request(request_id, other_id) is None


def test_non_pending_review_returns_409_conflict(app):
    from flask import jsonify
    from app.services.requests import ensure_pending

    @app.get("/test/pending")
    def pending_guard():
        ensure_pending({"status": "pending"})
        return jsonify({"ok": True})

    @app.get("/test/reviewed")
    def reviewed_guard():
        ensure_pending({"status": "approved"})
        return jsonify({"ok": True})

    assert app.test_client().get("/test/pending").status_code == 200
    conflict = app.test_client().get("/test/reviewed")
    assert conflict.status_code == 409
    assert conflict.get_json()["error"]["code"] == "invalid_state"
