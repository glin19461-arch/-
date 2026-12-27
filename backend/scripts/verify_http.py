"""Real HTTP smoke checks for the leave-system main path.

Run against a live Flask backend (optionally behind the Vite proxy):

    python scripts/verify_http.py

Environment variables:
    LEAVE_SYSTEM_BASE_URL       default: http://127.0.0.1:5173
    LEAVE_SYSTEM_STUDENT_PASSWORD  required
    LEAVE_SYSTEM_ADMIN_PASSWORD    required

The script exits non-zero when any check fails. Passwords are read from the
environment and never printed.
"""

import json
import os
import statistics
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from http.cookiejar import CookieJar


def make_session():
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
    return opener


def call(opener, base_url, method, path, payload=None, token=None):
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"Accept": "application/json"}
    if payload is not None:
        headers["Content-Type"] = "application/json; charset=utf-8"
    if token is not None:
        headers["X-CSRF-Token"] = token
    request = urllib.request.Request(
        base_url + path, data=data, method=method, headers=headers
    )
    try:
        with opener.open(request) as response:
            return response.status, json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read().decode("utf-8"))


def csrf(opener, base_url):
    status, body = call(opener, base_url, "GET", "/api/auth/me")
    assert status == 200 and body.get("ok") is True
    token = body["data"]["csrf_token"]
    assert isinstance(token, str) and len(token) >= 32
    return token


def login(opener, base_url, account, password):
    token = csrf(opener, base_url)
    status, body = call(opener, base_url, "POST", "/api/auth/login", {
        "account": account,
        "password": password,
    }, token)
    assert status == 200 and body.get("ok") is True, (status, body)
    return body["data"]["user"], body["data"]["csrf_token"]


def run_checks(base_url, student_password, admin_password, query_count=50):
    student = make_session()
    student_user, _ = login(student, base_url, "student_demo", student_password)

    start = datetime.now() + timedelta(days=3)
    end = start + timedelta(hours=8)
    created_status, created_body = call(student, base_url, "POST", "/api/student/requests", {
        "reason": "CI real HTTP check: attend practice and return on time.",
        "start_at": start.strftime("%Y-%m-%dT%H:%M"),
        "end_at": end.strftime("%Y-%m-%dT%H:%M"),
    }, csrf(student, base_url))
    assert created_status == 201, (created_status, created_body)
    request_id = created_body["data"]["request"]["id"]
    comment = "CI real HTTP check: approved, return on time."

    admin = make_session()
    admin_user, _ = login(admin, base_url, "admin", admin_password)
    approve_status, approve_body = call(admin, base_url, "POST", f"/api/admin/requests/{request_id}/decision", {
        "decision": "approved",
        "comment": comment,
    }, csrf(admin, base_url))
    assert approve_status == 200 and approve_body["data"]["request"]["status"] == "approved"

    detail_status, detail_body = call(student, base_url, "GET", f"/api/student/requests/{request_id}")
    assert detail_status == 200
    student_view = detail_body["data"]["request"]
    assert student_view["status"] == "approved"
    assert student_view["review_comment"] == comment
    assert student_view["reviewer_name"] == admin_user["display_name"]

    duplicate_status, duplicate_body = call(
        admin,
        base_url,
        "POST",
        f"/api/admin/requests/{request_id}/decision",
        {"decision": "rejected", "comment": "CI duplicate decision check."},
        csrf(admin, base_url),
    )
    assert duplicate_status == 409 and duplicate_body["error"]["code"] == "invalid_state"

    anonymous = make_session()
    anonymous_status, anonymous_body = call(anonymous, base_url, "GET", "/api/student/requests")
    assert anonymous_status == 401 and anonymous_body["error"]["code"] == "unauthorized"

    timings_ms = []
    for _ in range(query_count):
        started = time.perf_counter_ns()
        status, body = call(
            student,
            base_url,
            "GET",
            "/api/student/requests?status=pending&page=1&page_size=20",
        )
        elapsed_ms = (time.perf_counter_ns() - started) / 1_000_000
        assert status == 200 and body.get("ok") is True
        timings_ms.append(elapsed_ms)

    return {
        "base_url": base_url,
        "created_request_id": request_id,
        "steps": {
            "student_login": {"status": 200, "account": student_user["account"]},
            "create_request": {"status": created_status, "status_field": "pending"},
            "admin_login": {"status": 200, "account": admin_user["account"]},
            "admin_approve": {"status": approve_status, "status_field": "approved"},
            "student_view_result": {
                "status": detail_status,
                "status_field": student_view["status"],
            },
            "duplicate_decision": {
                "status": duplicate_status,
                "error_code": duplicate_body["error"]["code"],
            },
            "anonymous_list": {
                "status": anonymous_status,
                "error_code": anonymous_body["error"]["code"],
            },
        },
        "query_measurements": {
            "count": len(timings_ms),
            "median_ms": round(statistics.median(timings_ms), 3),
            "slowest_ms": round(max(timings_ms), 3),
            "min_ms": round(min(timings_ms), 3),
        },
    }


def main():
    base_url = os.environ.get("LEAVE_SYSTEM_BASE_URL", "http://127.0.0.1:5173").rstrip("/")
    student_password = os.environ.get("LEAVE_SYSTEM_STUDENT_PASSWORD")
    admin_password = os.environ.get("LEAVE_SYSTEM_ADMIN_PASSWORD")
    if not student_password or not admin_password:
        raise SystemExit(
            "LEAVE_SYSTEM_STUDENT_PASSWORD and LEAVE_SYSTEM_ADMIN_PASSWORD are required."
        )

    result = run_checks(base_url, student_password, admin_password)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except AssertionError as error:
        print(f"HTTP smoke check failed: {error}", file=sys.stderr)
        raise SystemExit(1)
