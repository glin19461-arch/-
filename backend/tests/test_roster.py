from datetime import datetime, timedelta

from app.db import get_db
from app.services.requests import PRODUCT_TIMEZONE
from conftest import login


def test_roster_requires_admin_and_includes_students_without_requests(client, user_factory):
    student = user_factory()
    user_factory(account="admin", role="admin")
    url = "/api/admin/students"
    assert client.get(url).status_code == 401
    login(client)
    assert client.get(url).status_code == 403
    login(client, account="admin")
    response = client.get(url)
    assert response.status_code == 200
    assert response.cache_control.no_store
    row, = response.json["data"]["items"]
    assert row["id"] == student
    assert row["active_id"] is row["pending_id"] is row["latest_id"] is None
    assert row["pending_ids"] == []
    assert "password_hash" not in row


def test_roster_separates_pending_from_active_and_expired_leave(app, client, user_factory):
    first = user_factory()
    second = user_factory(account="student2")
    reviewer = user_factory(account="admin", role="admin")
    now = datetime.now(PRODUCT_TIMEZONE).replace(tzinfo=None)

    def insert(owner, start, status):
        begin = now + timedelta(hours=start)
        return get_db().execute(
            """INSERT INTO leave_requests
               (student_id, reason, start_at, end_at, status, submit_at, created_at,
                updated_at, reviewer_id, review_comment, reviewed_at)
               VALUES (?, '外出参加活动', ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (owner, begin.isoformat(), (begin + timedelta(hours=2)).isoformat(),
             status, now.isoformat(), now.isoformat(), now.isoformat(),
             *((None, None, None) if status == "pending" else (reviewer, "", now.isoformat()))),
        ).lastrowid

    with app.app_context():
        active = insert(first, -1, "approved")
        older = insert(first, 6, "pending")
        pending = insert(first, 2, "pending")
        insert(second, -6, "approved")
        insert(second, 4, "approved")
        insert(second, -1, "rejected")
        insert(second, -1, "pending")
        get_db().commit()

    login(client, account="admin")
    a, b = client.get("/api/admin/students").json["data"]["items"]
    assert (a["active_id"], a["pending_id"], a["latest_id"]) == (active, pending, pending)
    assert a["pending_ids"] == [pending, older]
    assert b["active_id"] is None
    assert b["pending_id"] == b["latest_id"]
