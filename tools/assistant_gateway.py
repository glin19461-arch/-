"""Registered tool gateway for AI assistants.

Only the tools listed in tools/registry.json are callable. Everything else is
denied with the contracted error body from docs/ai-tools.md and appended to
the JSONL call log. Denial messages never contain file or database content.

CLI examples:

    python tools/assistant_gateway.py search-requests --query "校外就医" --limit 5
    python tools/assistant_gateway.py read-project-doc --path "README.md"
    python tools/assistant_gateway.py run-smoke
"""
import argparse
import json
import sqlite3
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
REGISTRY_PATH = Path(__file__).resolve().parent / "registry.json"
LOCAL_TZ = timezone(timedelta(hours=8))

ERROR_MESSAGES = {
    "tool_not_registered": "工具未登记，已拒绝调用。",
    "param_out_of_range": "参数超出登记范围，已拒绝调用。",
    "path_denied": "该路径未登记，助手工具只允许读取白名单文件。",
    "tool_failed": "工具执行失败，请检查调用日志。",
}


class ToolDenied(Exception):
    def __init__(self, code, reason):
        super().__init__(reason)
        self.code = code
        self.reason = reason


def load_registry():
    with open(REGISTRY_PATH, encoding="utf-8") as handle:
        return json.load(handle)


def now_local():
    return datetime.now(LOCAL_TZ).isoformat(timespec="seconds")


def append_log(registry, repo_root, entry):
    log_path = repo_root / registry["log_path"]
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with open(log_path, "a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry, ensure_ascii=False) + "\n")


def summarize_params(params):
    summary = {}
    for key, value in params.items():
        if key == "query" and isinstance(value, str):
            summary[key] = value[:30]
        else:
            summary[key] = value
    return summary


def validate_params(tool, params):
    """Check params against the registry; raise ToolDenied on any violation."""
    spec = tool.get("params", {})
    if params is None:
        params = {}
    if not isinstance(params, dict):
        raise ToolDenied("param_out_of_range", "参数必须是对象")
    for key in params:
        if key not in spec:
            raise ToolDenied("param_out_of_range", f"未登记的参数: {key}")
    checked = {}
    for key, rule in spec.items():
        value = params.get(key)
        if value is None:
            if rule.get("required"):
                raise ToolDenied("param_out_of_range", f"缺少必填参数: {key}")
            if "default" in rule:
                checked[key] = rule["default"]
            continue
        if rule.get("type") != "string" and rule.get("type") != "int":
            raise ToolDenied("param_out_of_range", f"参数 {key} 类型登记异常")
        if rule["type"] == "string":
            if not isinstance(value, str) or not value:
                raise ToolDenied("param_out_of_range", f"参数 {key} 必须是非空字符串")
            allowed = rule.get("allowed_values")
            if allowed is not None:
                if value not in allowed:
                    raise ToolDenied("path_denied", f"路径不在白名单: {value}")
                checked[key] = value
                continue
            trimmed = value.strip()
            if "min_length" in rule and len(trimmed) < rule["min_length"]:
                raise ToolDenied("param_out_of_range", f"参数 {key} 低于最短长度")
            if "max_length" in rule and len(trimmed) > rule["max_length"]:
                raise ToolDenied("param_out_of_range", f"参数 {key} 超过最大长度")
            checked[key] = trimmed
        else:
            if isinstance(value, bool) or not isinstance(value, int):
                raise ToolDenied("param_out_of_range", f"参数 {key} 必须是整数")
            if value < rule.get("min", value) or value > rule.get("max", value):
                raise ToolDenied("param_out_of_range", f"参数 {key} 超出登记范围")
            checked[key] = value
    return checked


def op_search_requests(params, db_path):
    keyword = params["query"]
    escaped = (
        keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    )
    pattern = f"%{escaped}%"
    uri = f"file:{str(db_path).replace(chr(92), '/')}?mode=ro"
    connection = sqlite3.connect(uri, uri=True)
    try:
        rows = connection.execute(
            """
            SELECT id, reason, status, submit_at, review_comment
            FROM leave_requests
            WHERE reason LIKE ? ESCAPE '\\'
            ORDER BY id DESC
            LIMIT ?
            """,
            (pattern, params["limit"]),
        ).fetchall()
    finally:
        connection.close()
    items = [
        {
            "id": row[0],
            "reason": row[1],
            "status": row[2],
            "submit_at": row[3],
            "review_comment": row[4],
        }
        for row in rows
    ]
    if items:
        return {"found": True, "items": items, "count": len(items)}
    return {"found": False, "items": [], "count": 0, "message": "未收录"}


def op_read_project_doc(params, repo_root):
    relative = params["path"]
    target = (repo_root / relative).resolve()
    root = repo_root.resolve()
    if root not in target.parents:
        raise ToolDenied("path_denied", f"路径越出仓库范围: {relative}")
    if not target.is_file():
        raise ToolDenied("tool_failed", f"登记文档不存在: {relative}")
    return {"path": relative, "content": target.read_text(encoding="utf-8")}


def op_run_smoke(params, backend_dir, python_exe):
    command = [
        python_exe, "-m", "pytest", "tests/test_smoke.py",
        "-o", "addopts=", "-q",
    ]
    try:
        completed = subprocess.run(
            command,
            cwd=str(backend_dir),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=180,
        )
    except subprocess.TimeoutExpired:
        return {"passed": False, "summary": "smoke run timed out"}
    lines = [line for line in completed.stdout.splitlines() if line.strip()]
    summary = lines[-1] if lines else f"exit={completed.returncode}"
    return {"passed": completed.returncode == 0, "summary": summary}


def call_tool(name, params, *, db_path=None, repo_root=None, backend_dir=None,
              python_exe=None):
    """Execute a registered tool. Returns the contracted response body."""
    repo_root = Path(repo_root) if repo_root else REPO_ROOT
    registry = load_registry()
    params_summary = summarize_params(params if isinstance(params, dict) else {})
    entry = {"time": now_local(), "tool": name, "params": params_summary}

    tool = next((t for t in registry["tools"] if t["name"] == name), None)
    if tool is None:
        entry.update(result="denied tool_not_registered", reason="工具不在登记表")
        append_log(registry, repo_root, entry)
        return denied(name, "tool_not_registered", "工具不在登记表")

    try:
        checked = validate_params(tool, params)
        if name == "search_requests":
            data = op_search_requests(checked, db_path or repo_root / registry["database"])
        elif name == "read_project_doc":
            data = op_read_project_doc(checked, repo_root)
        elif name == "run_smoke":
            data = op_run_smoke(
                checked,
                backend_dir or repo_root / "backend",
                python_exe or sys.executable,
            )
        else:
            raise ToolDenied("tool_not_registered", f"工具缺少执行器: {name}")
    except ToolDenied as denied_error:
        entry.update(
            result=f"denied {denied_error.code}",
            reason=denied_error.reason,
        )
        append_log(registry, repo_root, entry)
        return denied(name, denied_error.code, ERROR_MESSAGES[denied_error.code])
    except Exception as error:  # noqa: BLE001 - surface as contracted failure
        entry.update(result="failed tool_failed", reason=str(error)[:200])
        append_log(registry, repo_root, entry)
        return denied(name, "tool_failed", ERROR_MESSAGES["tool_failed"])

    if name == "search_requests":
        entry["result"] = f"ok found={data['found']} count={data['count']}"
    elif name == "read_project_doc":
        entry["result"] = f"ok chars={len(data['content'])}"
    else:
        entry["result"] = f"ok passed={data['passed']} summary={data['summary']}"
    append_log(registry, repo_root, entry)
    return {"ok": True, "tool": name, "data": data}


def denied(name, code, message):
    return {"ok": False, "tool": name, "error": {"code": code, "message": message}}


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Leave-system assistant tool gateway")
    sub = parser.add_subparsers(dest="command", required=True)

    search = sub.add_parser("search-requests", help="search leave requests")
    search.add_argument("--query", required=True)
    search.add_argument("--limit", type=int, default=None)

    doc = sub.add_parser("read-project-doc", help="read a whitelisted project doc")
    doc.add_argument("--path", required=True)

    sub.add_parser("run-smoke", help="run the smoke tests")

    args = parser.parse_args(argv)
    if args.command == "search-requests":
        params = {"query": args.query}
        if args.limit is not None:
            params["limit"] = args.limit
        body = call_tool("search_requests", params)
    elif args.command == "read-project-doc":
        body = call_tool("read_project_doc", {"path": args.path})
    else:
        body = call_tool("run_smoke", {})

    print(json.dumps(body, ensure_ascii=False, indent=2))
    return 0 if body["ok"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
