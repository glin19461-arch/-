"""Create an online SQLite backup and verify an independent restored copy."""

import argparse
import hashlib
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


TABLES = ("users", "leave_requests")


def file_sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def data_snapshot(connection):
    connection.row_factory = sqlite3.Row
    snapshot = {}
    for table in TABLES:
        rows = connection.execute(f"SELECT * FROM {table} ORDER BY rowid").fetchall()
        snapshot[table] = [dict(row) for row in rows]
    return snapshot


def snapshot_digest(snapshot):
    serialized = json.dumps(snapshot, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def schema_digest(connection):
    rows = connection.execute(
        "SELECT type, name, sql FROM sqlite_master "
        "WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name"
    ).fetchall()
    serialized = json.dumps([dict(row) for row in rows], ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def verify_database(connection):
    integrity = connection.execute("PRAGMA integrity_check").fetchone()[0]
    foreign_key_violations = connection.execute("PRAGMA foreign_key_check").fetchall()
    if integrity != "ok":
        raise RuntimeError(f"SQLite integrity_check failed: {integrity}")
    if foreign_key_violations:
        raise RuntimeError(f"SQLite foreign_key_check failed: {foreign_key_violations}")
    return {"integrity_check": integrity, "foreign_key_violations": 0}


def main():
    project_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=project_root / "backend" / "instance" / "leave-system.sqlite3",
    )
    parser.add_argument("--output-directory", type=Path)
    args = parser.parse_args()

    source_path = args.source.resolve()
    if not source_path.is_file():
        raise FileNotFoundError(f"Source database not found: {source_path}")

    timestamp = datetime.now(timezone.utc)
    output_directory = args.output_directory or (
        project_root / "artifacts" / "stage5" / f"backup-{timestamp:%Y%m%dT%H%M%SZ}"
    )
    output_directory.mkdir(parents=True, exist_ok=False)
    backup_path = output_directory / "backup.sqlite3"
    restored_path = output_directory / "restored.sqlite3"

    source_hash_before = file_sha256(source_path)
    source = sqlite3.connect(f"{source_path.as_uri()}?mode=ro", uri=True)
    source.execute("PRAGMA query_only = ON")
    source.row_factory = sqlite3.Row
    source_snapshot = data_snapshot(source)
    source_schema_digest = schema_digest(source)

    backup = sqlite3.connect(backup_path)
    try:
        source.backup(backup)
        backup.commit()
    finally:
        backup.close()

    backup_connection = sqlite3.connect(backup_path)
    restored = sqlite3.connect(restored_path)
    try:
        backup_connection.backup(restored)
        restored.commit()
    finally:
        restored.close()
        backup_connection.close()

    restored_connection = sqlite3.connect(restored_path)
    restored_connection.row_factory = sqlite3.Row
    try:
        restored_verification = verify_database(restored_connection)
        restored_snapshot = data_snapshot(restored_connection)
        restored_schema_digest = schema_digest(restored_connection)
    finally:
        restored_connection.close()

    source_snapshot_after = data_snapshot(source)
    source.close()
    source_hash_after = file_sha256(source_path)

    source_digest = snapshot_digest(source_snapshot)
    restored_digest = snapshot_digest(restored_snapshot)
    checks = {
        "source_file_unchanged": source_hash_before == source_hash_after,
        "source_stable_during_backup": source_snapshot == source_snapshot_after,
        "schema_matches": source_schema_digest == restored_schema_digest,
        "all_table_data_matches": source_digest == restored_digest,
    }
    if not all(checks.values()):
        raise RuntimeError(f"Backup verification failed: {checks}")

    verification_connection = sqlite3.connect(restored_path)
    verification_connection.row_factory = sqlite3.Row
    try:
        status_counts = {
            row["status"]: row["count"]
            for row in verification_connection.execute(
                "SELECT status, COUNT(*) AS count FROM leave_requests GROUP BY status"
            )
        }
        table_counts = {
            table: verification_connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            for table in TABLES
        }
    finally:
        verification_connection.close()

    result = {
        "created_at": timestamp.isoformat(),
        "source": str(source_path),
        "backup": str(backup_path),
        "restored": str(restored_path),
        "checks": checks,
        **restored_verification,
        "table_counts": table_counts,
        "status_counts": status_counts,
        "source_sha256_before": source_hash_before,
        "source_sha256_after": source_hash_after,
        "schema_sha256": restored_schema_digest,
        "data_sha256": restored_digest,
        "backup_bytes": backup_path.stat().st_size,
        "restored_bytes": restored_path.stat().st_size,
    }
    report_path = output_directory / "verification.json"
    report_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
