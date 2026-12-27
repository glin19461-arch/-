from datetime import datetime, timedelta

from conftest import login

START_AT = datetime.now() + timedelta(days=2)
VALID_REQUEST = {
    "reason": "因家庭事务需要请假回家处理",
    "start_at": START_AT.isoformat(timespec="minutes"),
    "end_at": (START_AT + timedelta(hours=8)).isoformat(timespec="minutes"),
}


def create_request(app, student_id, reason="因家庭事务需要请假回家处理"):
    from app.db import get_db
    with app.app_context():
        db = get_db()
        cursor = db.execute(
            """
            INSERT INTO leave_requests
                (student_id, reason, start_at, end_at, submit_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (student_id, reason, "2026-11-10T09:00", "2026-11-10T18:00",
             "2026-11-05T10:00", "2026-11-05T10:00", "2026-11-05T10:00"),
        )
        db.commit()
        return cursor.lastrowid


def test_student_creates_pending_request_without_mass_assignment(app, client, user_factory):
    student_id = user_factory()
    login(client)
    response = client.post("/api/student/requests", json={
        **VALID_REQUEST,
        "status": "approved",
        "student_id": 99999,
        "reviewer_id": 1,
    })

    assert response.status_code == 201
    created = response.get_json()["data"]["request"]
    assert created["student_id"] == student_id
    assert created["status"] == "pending"
    assert created["reviewer_id"] is None
    assert created["review_comment"] is None
    assert created["submit_at"] is not None

    detail = client.get(f"/api/student/requests/{created['id']}")
    assert detail.status_code == 200
    assert detail.get_json()["data"]["request"]["reason"] == VALID_REQUEST["reason"]


def test_create_validates_reason_and_time_order(client, user_factory):
    user_factory()
    login(client)

    short_reason = client.post("/api/student/requests", json={
        **VALID_REQUEST, "reason": "太短"
    })
    assert short_reason.status_code == 400
    assert "reason" in short_reason.get_json()["error"]["fields"]

    reversed_time = client.post("/api/student/requests", json={
        **VALID_REQUEST, "end_at": VALID_REQUEST["start_at"]
    })
    assert reversed_time.status_code == 400
    assert "end_at" in reversed_time.get_json()["error"]["fields"]


def test_create_enforces_reason_boundaries_and_future_start(app, client, user_factory):
    user_factory()
    login(client)

    accepted = client.post("/api/student/requests", json={
        **VALID_REQUEST, "reason": "校外就医吗"
    })
    assert accepted.status_code == 201

    invalid_payloads = [
        {"reason": "短期就医"},
        {"reason": "假" * 501},
        {"start_at": (datetime.now() - timedelta(minutes=5)).isoformat(timespec="minutes")},
    ]
    for changes in invalid_payloads:
        response = client.post("/api/student/requests", json={**VALID_REQUEST, **changes})
        assert response.status_code == 400

    with app.app_context():
        from app.db import get_db
        assert get_db().execute("SELECT COUNT(*) FROM leave_requests").fetchone()[0] == 1


def test_student_list_is_owned_filtered_and_paginated(app, client, user_factory):
    student_id = user_factory()
    other_id = user_factory(account="other-student")
    first = create_request(app, student_id)
    create_request(app, student_id)
    create_request(app, student_id)
    create_request(app, other_id)
    login(client)

    response = client.get("/api/student/requests?status=pending&page=2&page_size=1")
    assert response.status_code == 200
    data = response.get_json()["data"]
    assert len(data["items"]) == 1
    assert data["items"][0]["student_id"] == student_id
    assert data["pagination"] == {
        "page": 2, "page_size": 1, "total": 3, "total_pages": 3
    }
    assert data["counts"] == {"all": 3, "pending": 3, "approved": 0, "rejected": 0}

    keyword_data = client.get("/api/student/requests?keyword=家庭").get_json()["data"]
    assert keyword_data["pagination"]["total"] == 3
    assert client.get("/api/student/requests?keyword=不存在").get_json()["data"]["items"] == []

    all_items = client.get("/api/student/requests?page_size=20").get_json()["data"]["items"]
    assert len(all_items) == 3
    assert all(item["student_id"] == student_id for item in all_items)
    assert client.get(f"/api/student/requests/{first}").status_code == 200


def test_student_cannot_read_another_students_request(app, client, user_factory):
    user_factory()
    other_id = user_factory(account="other-student")
    other_request = create_request(app, other_id)
    login(client)

    response = client.get(f"/api/student/requests/{other_request}")
    assert response.status_code == 404
    assert response.get_json()["error"]["code"] == "not_found"
    assert client.get("/api/student/requests/99999").status_code == 404


def test_student_request_routes_enforce_authentication_and_role(client, user_factory):
    assert client.get("/api/student/requests").status_code == 401
    assert client.post("/api/student/requests", json=VALID_REQUEST).status_code == 401

    user_factory(account="admin", role="admin", password="AdminTest1!")
    login(client, account="admin", password="AdminTest1!")
    assert client.get("/api/student/requests").status_code == 403
    assert client.post("/api/student/requests", json=VALID_REQUEST).status_code == 403


def test_list_rejects_invalid_filters_and_pagination(client, user_factory):
    user_factory()
    login(client)
    response = client.get("/api/student/requests?status=unknown&page=0&page_size=1000")
    assert response.status_code == 400
    fields = response.get_json()["error"]["fields"]
    assert set(fields) == {"status", "page", "page_size"}
