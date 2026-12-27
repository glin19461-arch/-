"""Smoke checks for report 5: one main-path pass, one failure-path pass.

Run from backend/:

    .\\.venv\\Scripts\\python.exe -m pytest tests\\test_smoke.py -v

The main-path check proves the four workflow steps still complete end to end
against the real Flask app and a fresh SQLite database. The failure-path check
proves a missing request still returns a readable 404 instead of an empty page.
"""
from datetime import datetime, timedelta

from conftest import CsrfTestClient, login


def test_smoke_main_path_login_create_approve_view(app, client, user_factory):
    user_factory("student_demo", "student", "CorrectHorse1!")
    user_factory("admin", "admin", "AdminCheck1!")

    assert login(client).status_code == 200

    start = (datetime.now() + timedelta(days=3)).isoformat(timespec="minutes")
    end = (datetime.now() + timedelta(days=3, hours=8)).isoformat(timespec="minutes")
    created = client.post("/api/student/requests", json={
        "reason": "冒烟测试：参加专业实践并按时返校。",
        "start_at": start,
        "end_at": end,
    })
    assert created.status_code == 201
    payload = created.get_json()["data"]["request"]
    assert payload["status"] == "pending"
    request_id = payload["id"]

    admin_client = CsrfTestClient(app, app.response_class)
    admin_login = admin_client.post(
        "/api/auth/login", json={"account": "admin", "password": "AdminCheck1!"}
    )
    assert admin_login.status_code == 200

    approved = admin_client.post(
        f"/api/admin/requests/{request_id}/decision",
        json={"decision": "approved", "comment": "冒烟测试：同意，请按时返校。"},
    )
    assert approved.status_code == 200
    assert approved.get_json()["data"]["request"]["status"] == "approved"

    viewed = client.get(f"/api/student/requests/{request_id}")
    assert viewed.status_code == 200
    result = viewed.get_json()["data"]["request"]
    assert result["status"] == "approved"
    assert result["reviewer_name"] == "示例管理员"
    assert result["review_comment"] == "冒烟测试：同意，请按时返校。"


def test_smoke_failure_path_missing_request_returns_readable_404(client, user_factory):
    user_factory()
    login(client)

    missing = client.get("/api/student/requests/999999")
    assert missing.status_code == 404
    body = missing.get_json()
    assert body["ok"] is False
    assert body["error"]["code"] == "not_found"
    assert "未找到该请假申请" in body["error"]["message"]
