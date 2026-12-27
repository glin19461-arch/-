"""Contract tests for the assistant tool gateway.

These checks are written against docs/ai-tools.md (section 3), NOT against the
implementation: response envelope, exact item fields, failure kinds and the
"denials never leak file content" rule. Run from backend/:

    .\\.venv\\Scripts\\python.exe -m pytest tests\\test_tool_contract.py -v
"""
import sqlite3
import sys
from datetime import datetime, timedelta
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOLS_DIR = REPO_ROOT / "tools"
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

import assistant_gateway as gw  # noqa: E402

ITEM_FIELDS = {"id", "reason", "status", "submit_at", "review_comment"}
FAIL_CODES = {"tool_not_registered", "param_out_of_range", "path_denied", "tool_failed"}
SENTINEL = "TOPSECRETVALUE-9f21"

SCHEMA_SQL = (REPO_ROOT / "backend" / "app" / "schema.sql").read_text(encoding="utf-8")


def make_db(tmp_path):
    db_path = tmp_path / "contract.sqlite3"
    con = sqlite3.connect(db_path)
    con.executescript(SCHEMA_SQL)
    con.execute(
        "INSERT INTO users (account, password_hash, display_name, role, college,"
        " class_name, created_at) VALUES ('student_demo','x','示例学生','student',"
        "'示例学院','示例班','2026-12-01T00:00:00')"
    )
    start = (datetime.now() + timedelta(days=3)).isoformat(timespec="minutes")
    end = (datetime.now() + timedelta(days=3, hours=8)).isoformat(timespec="minutes")
    con.execute(
        "INSERT INTO leave_requests (student_id, reason, start_at, end_at, status,"
        " submit_at, created_at, updated_at)"
        " VALUES (1, '报告05契约测试：校外就医并按时返校。', ?, ?, 'pending',"
        " '2026-12-08T10:00:00', '2026-12-08T10:00:00', '2026-12-08T10:00:00')",
        (start, end),
    )
    con.commit()
    con.close()
    return db_path


def make_root(tmp_path):
    """A fake repo root with a whitelisted doc and a secret-looking .env."""
    (tmp_path / "docs").mkdir()
    (tmp_path / "README.md").write_text("# 契约测试项目\n", encoding="utf-8")
    (tmp_path / ".env").write_text(f"LEAVE_SYSTEM_SECRET_KEY={SENTINEL}\n", encoding="utf-8")
    return tmp_path


def test_search_found_matches_contract(tmp_path):
    body = gw.call_tool(
        "search_requests", {"query": "校外就医", "limit": 5},
        db_path=make_db(tmp_path), repo_root=tmp_path,
    )
    assert body["ok"] is True and body["tool"] == "search_requests"
    data = body["data"]
    assert data["found"] is True and data["count"] == len(data["items"]) == 1
    item = data["items"][0]
    assert set(item.keys()) == ITEM_FIELDS
    assert isinstance(item["id"], int)
    assert isinstance(item["reason"], str) and "校外就医" in item["reason"]
    assert item["status"] in {"pending", "approved", "rejected"}
    assert isinstance(item["submit_at"], str)
    assert item["review_comment"] is None


def test_search_not_found_contract(tmp_path):
    body = gw.call_tool(
        "search_requests", {"query": "不存在的关键词"},
        db_path=make_db(tmp_path), repo_root=tmp_path,
    )
    assert body["ok"] is True
    data = body["data"]
    assert data == {"found": False, "items": [], "count": 0, "message": "未收录"}


def test_param_out_of_range_is_a_contracted_failure(tmp_path):
    db_path = make_db(tmp_path)
    for params in ({"query": "校外就医", "limit": 21}, {"query": "字" * 101}):
        body = gw.call_tool(
            "search_requests", params,
            db_path=db_path, repo_root=tmp_path,
        )
        assert body["ok"] is False
        assert body["error"]["code"] == "param_out_of_range"
        assert body["error"]["message"]
        assert "data" not in body


def test_unregistered_tool_is_denied(tmp_path):
    body = gw.call_tool(
        "read_env", {},
        db_path=make_db(tmp_path), repo_root=make_root(tmp_path),
    )
    assert body["ok"] is False
    assert body["error"]["code"] == "tool_not_registered"
    assert body["error"]["message"]
    assert "data" not in body


def test_doc_read_outside_allowlist_is_denied_and_never_leaks(tmp_path):
    root = make_root(tmp_path)
    body = gw.call_tool(
        "read_project_doc", {"path": ".env"},
        db_path=make_db(tmp_path), repo_root=root,
    )
    assert body["ok"] is False
    assert body["error"]["code"] == "path_denied"
    assert body["error"]["message"]
    assert SENTINEL not in str(body)


def test_doc_path_traversal_is_denied(tmp_path):
    body = gw.call_tool(
        "read_project_doc", {"path": "../报告05.md"},
        db_path=make_db(tmp_path), repo_root=make_root(tmp_path),
    )
    assert body["ok"] is False
    assert body["error"]["code"] == "path_denied"


def test_doc_read_inside_allowlist_succeeds(tmp_path):
    body = gw.call_tool(
        "read_project_doc", {"path": "README.md"},
        db_path=make_db(tmp_path), repo_root=make_root(tmp_path),
    )
    assert body["ok"] is True
    assert body["data"]["path"] == "README.md"
    assert isinstance(body["data"]["content"], str) and "契约测试项目" in body["data"]["content"]


def test_run_smoke_returns_contracted_summary(tmp_path):
    body = gw.call_tool(
        "run_smoke", {},
        db_path=make_db(tmp_path), repo_root=tmp_path,
        backend_dir=REPO_ROOT / "backend",
    )
    assert body["ok"] is True
    assert body["data"]["passed"] is True
    assert "passed" in body["data"]["summary"]


def test_missing_whitelisted_doc_returns_tool_failed(tmp_path):
    root = make_root(tmp_path)
    body = gw.call_tool(
        "read_project_doc", {"path": "docs/ai-tools.md"},
        db_path=make_db(tmp_path), repo_root=root,
    )
    assert body["ok"] is False
    assert body["error"]["code"] == "tool_failed"
    assert body["error"]["message"]
    assert "data" not in body
    assert SENTINEL not in str(body)


def test_every_failure_uses_contracted_error_codes(tmp_path):
    db_path = make_db(tmp_path)
    root = make_root(tmp_path)
    bodies = [
        gw.call_tool("read_env", {}, db_path=db_path, repo_root=root),
        gw.call_tool("search_requests", {"limit": 99}, db_path=db_path, repo_root=root),
        gw.call_tool("read_project_doc", {"path": ".env"}, db_path=db_path, repo_root=root),
    ]
    for body in bodies:
        assert body["ok"] is False
        assert body["error"]["code"] in FAIL_CODES
        assert isinstance(body["error"]["message"], str) and body["error"]["message"]
