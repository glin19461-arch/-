from datetime import datetime, timezone

import pytest

from app.db import get_db
from conftest import login

ADMIN = {"account": "admin", "role": "admin", "password": "AdminTest1!"}


@pytest.fixture
def request_factory(app):
    def create_request(student_id, reason="因校外就医需要临时请假", start_at="2026-11-12T09:00"):
        with app.app_context():
            now = datetime.now(timezone.utc).isoformat()
            cursor = get_db().execute(
                """
                INSERT INTO leave_requests
                    (student_id, reason, start_at, end_at, submit_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (student_id, reason, start_at, "2026-11-12T18:00", now, now, now),
            )
            get_db().commit()
            return cursor.lastrowid
    return create_request


def login_admin(client):
    return login(client, account=ADMIN["account"], password=ADMIN["password"])


def test_admin_list_enforces_role_and_returns_cross_student_filters(
    client, user_factory, request_factory
):
    student_id = user_factory()
    other_id = user_factory(account="other-student")
    user_factory(**ADMIN)
    first_id = request_factory(student_id, "家庭事务请假")
    second_id = request_factory(other_id, "校外就医复查")

    assert client.get("/api/admin/requests").status_code == 401
    login(client)
    assert client.get("/api/admin/requests").status_code == 403

    client.post("/api/auth/logout")
    login_admin(client)
    response = client.get("/api/admin/requests?status=pending&page_size=1&page=1")
    assert response.status_code == 200
    data = response.get_json()["data"]
    assert data["pagination"] == {"page": 1, "page_size": 1, "total": 2, "total_pages": 2}
    assert data["counts"] == {"all": 2, "pending": 2, "approved": 0, "rejected": 0}
    assert len(data["items"]) == 1
    assert data["items"][0]["student"]["account"] in {"student_demo", "other-student"}
    assert data["items"][0]["student"]["display_name"] == "示例学生"

    search = client.get("/api/admin/requests?keyword=复查").get_json()["data"]
    assert [item["id"] for item in search["items"]] == [second_id]
    assert client.get("/api/admin/requests?keyword=家庭").get_json()["data"]["items"][0]["id"] == first_id
    assert client.get("/api/admin/requests?status=unknown").status_code == 400


def test_admin_detail_includes_student_and_missing_is_json_404(
    client, user_factory, request_factory
):
    student_id = user_factory()
    user_factory(**ADMIN)
    request_id = request_factory(student_id)
    login_admin(client)

    response = client.get(f"/api/admin/requests/{request_id}")
    assert response.status_code == 200
    request_data = response.get_json()["data"]["request"]
    assert request_data["student"] == {
        "id": student_id,
        "account": "student_demo",
        "display_name": "示例学生",
        "college": "示例学院",
        "class_name": "软件工程示例班",
    }
    assert request_data["reviewer"] is None

    missing = client.get("/api/admin/requests/99999")
    assert missing.status_code == 404
    assert missing.get_json()["error"]["code"] == "not_found"


def test_approve_uses_session_reviewer_and_student_reads_same_result(
    app, client, user_factory, request_factory
):
    student_id = user_factory()
    admin_id = user_factory(**ADMIN)
    request_id = request_factory(student_id)
    login_admin(client)

    response = client.post(
        f"/api/admin/requests/{request_id}/decision",
        json={"decision": "approved", "comment": "  同意，请按时返校。  ", "reviewer_id": 99999},
    )
    assert response.status_code == 200
    result = response.get_json()["data"]["request"]
    assert result["status"] == "approved"
    assert result["reviewer_id"] == admin_id
    assert result["reviewer"]["account"] == "admin"
    assert result["review_comment"] == "同意，请按时返校。"
    assert result["reviewed_at"]

    client.post("/api/auth/logout")
    login(client)
    student_result = client.get(f"/api/student/requests/{request_id}").get_json()["data"]["request"]
    assert student_result["status"] == result["status"]
    assert student_result["review_comment"] == result["review_comment"]
    assert student_result["reviewed_at"] == result["reviewed_at"]
    assert student_result["reviewer_name"] == result["reviewer"]["display_name"]


def test_decision_validation_rejects_invalid_values_without_changing_request(
    app, client, user_factory, request_factory
):
    student_id = user_factory()
    user_factory(**ADMIN)
    request_id = request_factory(student_id)
    login_admin(client)

    invalid_decision = client.post(
        f"/api/admin/requests/{request_id}/decision", json={"decision": "pending"}
    )
    assert invalid_decision.status_code == 400
    assert "decision" in invalid_decision.get_json()["error"]["fields"]

    for comment in (None, "", "   "):
        response = client.post(
            f"/api/admin/requests/{request_id}/decision",
            json={"decision": "rejected", "comment": comment},
        )
        assert response.status_code == 400
        assert "comment" in response.get_json()["error"]["fields"]

    too_long = client.post(
        f"/api/admin/requests/{request_id}/decision",
        json={"decision": "approved", "comment": "长" * 501},
    )
    assert too_long.status_code == 400
    with app.app_context():
        row = get_db().execute("SELECT * FROM leave_requests WHERE id = ?", (request_id,)).fetchone()
        assert row["status"] == "pending"
        assert row["reviewer_id"] is None
        assert row["review_comment"] is None


def test_rejection_trims_comment_and_approval_allows_empty_comment(
    client, user_factory, request_factory
):
    student_id = user_factory()
    user_factory(**ADMIN)
    rejected_id = request_factory(student_id, "需要驳回的申请")
    approved_id = request_factory(student_id, "需要通过的申请")
    login_admin(client)

    rejected = client.post(
        f"/api/admin/requests/{rejected_id}/decision",
        json={"decision": "rejected", "comment": "  时间信息需要补充。  "},
    )
    assert rejected.status_code == 200
    assert rejected.get_json()["data"]["request"]["status"] == "rejected"
    assert rejected.get_json()["data"]["request"]["review_comment"] == "时间信息需要补充。"

    approved = client.post(
        f"/api/admin/requests/{approved_id}/decision", json={"decision": "approved"}
    )
    assert approved.status_code == 200
    assert approved.get_json()["data"]["request"]["review_comment"] == ""


def test_missing_and_duplicate_decision_do_not_overwrite_first_result(
    app, client, user_factory, request_factory
):
    student_id = user_factory()
    user_factory(**ADMIN)
    request_id = request_factory(student_id)
    login_admin(client)

    assert client.post(
        "/api/admin/requests/99999/decision", json={"decision": "approved"}
    ).status_code == 404
    first = client.post(
        f"/api/admin/requests/{request_id}/decision",
        json={"decision": "approved", "comment": "第一次审批结果"},
    )
    assert first.status_code == 200
    first_result = first.get_json()["data"]["request"]

    duplicate = client.post(
        f"/api/admin/requests/{request_id}/decision",
        json={"decision": "rejected", "comment": "试图覆盖首次结果"},
    )
    assert duplicate.status_code == 409
    assert duplicate.get_json()["error"]["code"] == "invalid_state"
    with app.app_context():
        row = get_db().execute("SELECT * FROM leave_requests WHERE id = ?", (request_id,)).fetchone()
        assert row["status"] == "approved"
        assert row["review_comment"] == "第一次审批结果"
        assert row["reviewed_at"] == first_result["reviewed_at"]


def test_decision_rejects_cross_origin_request(client, user_factory, request_factory):
    student_id = user_factory()
    user_factory(**ADMIN)
    request_id = request_factory(student_id)
    login_admin(client)

    response = client.post(
        f"/api/admin/requests/{request_id}/decision",
        json={"decision": "approved"},
        headers={"Origin": "https://malicious.example"},
    )
    assert response.status_code == 403
    assert response.get_json()["error"]["code"] == "invalid_origin"
