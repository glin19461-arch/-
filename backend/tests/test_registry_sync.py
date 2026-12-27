import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TOOLS_DIR = REPO_ROOT / "tools"
if str(TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(TOOLS_DIR))

import check_registry_sync as sync  # noqa: E402


def source_paths():
    return (
        REPO_ROOT / "tools" / "registry.json",
        REPO_ROOT / "docs" / "ai-tools.md",
        REPO_ROOT / "backend" / "tests" / "test_tool_contract.py",
    )


def copied_sources(tmp_path):
    registry_path = tmp_path / "tools" / "registry.json"
    docs_path = tmp_path / "docs" / "ai-tools.md"
    tests_path = tmp_path / "backend" / "tests" / "test_tool_contract.py"
    for source, target in zip(source_paths(), (registry_path, docs_path, tests_path)):
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    return registry_path, docs_path, tests_path


def test_current_registry_docs_and_contract_tests_are_consistent():
    assert sync.collect_problems(*source_paths()) == []


def test_detects_a_registered_tool_missing_from_docs(tmp_path):
    registry_path, docs_path, tests_path = copied_sources(tmp_path)
    docs = docs_path.read_text(encoding="utf-8")
    docs_path.write_text(
        docs.replace("| `run_smoke` |", "| `other_tool` |"), encoding="utf-8"
    )

    problems = sync.collect_problems(registry_path, docs_path, tests_path)
    assert any("run_smoke" in problem for problem in problems)


def test_detects_an_uncovered_registered_parameter(tmp_path):
    registry_path, docs_path, tests_path = copied_sources(tmp_path)
    registry = registry_path.read_text(encoding="utf-8")
    registry_path.write_text(
        registry.replace('"limit":', '"unused_limit":', 1), encoding="utf-8"
    )

    problems = sync.collect_problems(registry_path, docs_path, tests_path)
    assert any("unused_limit" in problem for problem in problems)


def test_detects_a_declared_error_code_without_explicit_assertion(tmp_path):
    registry_path, docs_path, tests_path = copied_sources(tmp_path)
    tests = tests_path.read_text(encoding="utf-8")
    tests_path.write_text(
        tests.replace('"tool_failed"', '"unchecked_failure"'), encoding="utf-8"
    )

    problems = sync.collect_problems(registry_path, docs_path, tests_path)
    assert any("tool_failed" in problem for problem in problems)
