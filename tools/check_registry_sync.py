"""Verify tools/registry.json, docs/ai-tools.md and contract tests stay aligned.

Checks:
- registry tool names and parameter names match the documentation table;
- every registered error code is documented;
- every registered tool and parameter is exercised by direct test calls;
- every registered error code has an explicit assertion in a contract test.

Exit code is 0 when consistent, 1 otherwise.
"""

from __future__ import annotations

import argparse
import ast
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_REGISTRY = REPO_ROOT / "tools" / "registry.json"
DEFAULT_DOCS = REPO_ROOT / "docs" / "ai-tools.md"
DEFAULT_TESTS = REPO_ROOT / "backend" / "tests" / "test_tool_contract.py"
PARAM_REF = re.compile(r"`([A-Za-z_][A-Za-z0-9_]*)`\s*[：:]")


def load_registry(path: Path, problems: list[str]) -> dict | None:
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        problems.append(f"登记表无法读取或解析: {error}")
        return None
    if not isinstance(data, dict):
        problems.append("登记表顶层必须是对象")
        return None
    tools = data.get("tools")
    if not isinstance(tools, list) or not tools:
        problems.append("登记表必须包含非空 tools 数组")
        return data
    seen_tools = set()
    for tool in tools:
        if not isinstance(tool, dict):
            problems.append("登记表中的工具项必须是对象")
            continue
        name = tool.get("name")
        if not isinstance(name, str) or not name:
            problems.append("登记表存在缺少 name 的工具")
            continue
        if name in seen_tools:
            problems.append(f"登记表重复登记工具: {name}")
        seen_tools.add(name)
        params = tool.get("params")
        if not isinstance(params, dict):
            problems.append(f"工具 {name} 缺少 params 对象")
            continue
        for param_name, rule in params.items():
            if not isinstance(rule, dict) or rule.get("type") not in {"string", "int"}:
                problems.append(f"工具 {name} 参数 {param_name} 的类型登记无效")
    codes = data.get("error_codes")
    if (
        not isinstance(codes, list)
        or not codes
        or not all(isinstance(code, str) and code for code in codes)
    ):
        problems.append("登记表 error_codes 必须是非空字符串数组")
    elif len(codes) != len(set(codes)):
        problems.append("登记表 error_codes 存在重复项")
    return data


def documented_contract(docs_path: Path, problems: list[str]) -> tuple[set[str], dict[str, set[str]]]:
    try:
        docs = Path(docs_path).read_text(encoding="utf-8")
    except OSError as error:
        problems.append(f"工具文档无法读取: {error}")
        return set(), {}
    if "## 1." not in docs or "## 2." not in docs:
        problems.append("工具文档缺少第 1 节或第 2 节标题")
        return set(), {}
    section = docs.split("## 1.", 1)[1].split("## 2.", 1)[0]
    tools: set[str] = set()
    params: dict[str, set[str]] = {}
    for line in section.splitlines():
        if not line.lstrip().startswith("|"):
            continue
        columns = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(columns) < 3 or not (columns[0].startswith("`") and columns[0].endswith("`")):
            continue
        name = columns[0].strip("`")
        if name in tools:
            problems.append(f"工具文档重复列出工具: {name}")
        tools.add(name)
        params[name] = set(PARAM_REF.findall(columns[2]))
    return tools, params


def test_contracts(
    tests_path: Path, declared_codes: set[str], problems: list[str]
) -> tuple[set[str], dict[str, set[str]], set[str]]:
    try:
        source = Path(tests_path).read_text(encoding="utf-8")
        tree = ast.parse(source)
    except (OSError, SyntaxError) as error:
        problems.append(f"契约测试无法读取或解析: {error}")
        return set(), {}, set()
    functions = [
        node
        for node in ast.walk(tree)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
        and node.name.startswith("test_")
    ]
    if not functions:
        problems.append("契约测试文件中没有 test_ 函数")
    used_tools: set[str] = set()
    used_params: dict[str, set[str]] = defaultdict(set)
    asserted_codes: set[str] = set()
    for function in functions:
        for node in ast.walk(function):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr == "call_tool"
                and node.args
                and isinstance(node.args[0], ast.Constant)
                and isinstance(node.args[0].value, str)
            ):
                tool_name = node.args[0].value
                used_tools.add(tool_name)
                if len(node.args) > 1 and isinstance(node.args[1], ast.Dict):
                    for key in node.args[1].keys:
                        if isinstance(key, ast.Constant) and isinstance(key.value, str):
                            used_params[tool_name].add(key.value)
            if isinstance(node, ast.Assert):
                for child in ast.walk(node.test):
                    if (
                        isinstance(child, ast.Constant)
                        and isinstance(child.value, str)
                        and child.value in declared_codes
                    ):
                        asserted_codes.add(child.value)
    return used_tools, used_params, asserted_codes


def collect_problems(
    registry_path: Path = DEFAULT_REGISTRY,
    docs_path: Path = DEFAULT_DOCS,
    tests_path: Path = DEFAULT_TESTS,
) -> list[str]:
    problems: list[str] = []
    registry = load_registry(Path(registry_path), problems)
    if not isinstance(registry, dict):
        return problems
    tools = registry.get("tools")
    if not isinstance(tools, list):
        return problems
    declared_tools = {
        tool["name"]
        for tool in tools
        if isinstance(tool, dict) and isinstance(tool.get("name"), str)
    }
    declared_params = {
        tool["name"]: set(tool.get("params", {}).keys())
        for tool in tools
        if isinstance(tool, dict)
        and isinstance(tool.get("name"), str)
        and isinstance(tool.get("params"), dict)
    }
    codes_list = registry.get("error_codes")
    declared_codes = {
        code for code in codes_list if isinstance(code, str)
    } if isinstance(codes_list, list) else set()

    doc_tools, doc_params = documented_contract(Path(docs_path), problems)
    for name in sorted(declared_tools - doc_tools):
        problems.append(f"登记工具未在 docs/ai-tools.md 第 1 节列出: {name}")
    for name in sorted(doc_tools - declared_tools):
        problems.append(f"docs/ai-tools.md 第 1 节列出未登记工具: {name}")
    for name in sorted(declared_tools & doc_tools):
        missing = declared_params.get(name, set()) - doc_params.get(name, set())
        extra = doc_params.get(name, set()) - declared_params.get(name, set())
        for param in sorted(missing):
            problems.append(f"工具 {name} 的参数未写入文档: {param}")
        for param in sorted(extra):
            problems.append(f"工具 {name} 的文档参数未在登记表声明: {param}")

    docs_text = Path(docs_path).read_text(encoding="utf-8") if Path(docs_path).is_file() else ""
    for code in sorted(declared_codes):
        if not re.search(rf"\b{re.escape(code)}\b", docs_text):
            problems.append(f"登记错误码未写入 docs/ai-tools.md: {code}")

    used_tools, used_params, asserted_codes = test_contracts(
        Path(tests_path), declared_codes, problems
    )
    for name in sorted(declared_tools - used_tools):
        problems.append(f"登记工具缺少契约测试中的直接调用: {name}")
    for name in sorted(declared_tools & used_tools):
        for param in sorted(declared_params.get(name, set()) - used_params.get(name, set())):
            problems.append(f"工具 {name} 的参数缺少契约测试调用覆盖: {param}")
    for code in sorted(declared_codes - asserted_codes):
        problems.append(f"登记错误码缺少契约测试的显式断言: {code}")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registry", type=Path, default=DEFAULT_REGISTRY)
    parser.add_argument("--docs", type=Path, default=DEFAULT_DOCS)
    parser.add_argument("--tests", type=Path, default=DEFAULT_TESTS)
    args = parser.parse_args(argv)
    problems = collect_problems(args.registry, args.docs, args.tests)
    if problems:
        print(json.dumps({"consistent": False, "problems": problems}, ensure_ascii=False, indent=2))
        return 1
    print(json.dumps({"consistent": True, "registry": str(args.registry)}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
