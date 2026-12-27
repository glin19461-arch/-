import sqlite3

from flask import current_app, g


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(
            current_app.config["DATABASE"],
            detect_types=sqlite3.PARSE_DECLTYPES,
        )
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


def close_db(_error=None):
    database = g.pop("db", None)
    if database is not None:
        database.close()


def init_db():
    database = get_db()
    migrate_legacy_reason_constraint(database)
    with current_app.open_resource("schema.sql", mode="r", encoding="utf-8") as schema:
        database.executescript(schema.read())
    # Existing profiles and applications keep their original data.
    with database:
        if not any(row["name"] == "avatar" for row in database.execute("PRAGMA table_info(users)")):
            database.execute("ALTER TABLE users ADD COLUMN avatar TEXT")
        if not any(row["name"] == "scene" for row in database.execute("PRAGMA table_info(leave_requests)")):
            database.execute("ALTER TABLE leave_requests ADD COLUMN scene TEXT")


def migrate_legacy_reason_constraint(database):
    row = database.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'leave_requests'"
    ).fetchone()
    if row is None or "BETWEEN 10 AND 1000" not in row["sql"]:
        return

    create_table = row["sql"].replace("BETWEEN 10 AND 1000", "BETWEEN 5 AND 500")
    try:
        database.executescript(
            "PRAGMA foreign_keys = OFF;\n"
            "BEGIN IMMEDIATE;\n"
            "ALTER TABLE leave_requests RENAME TO leave_requests_legacy;\n"
            f"{create_table};\n"
            "INSERT INTO leave_requests SELECT * FROM leave_requests_legacy;\n"
            "DROP TABLE leave_requests_legacy;\n"
            "COMMIT;\n"
            "PRAGMA foreign_keys = ON;"
        )
    except Exception:
        database.rollback()
        database.execute("PRAGMA foreign_keys = ON")
        raise


def init_app(app):
    app.teardown_appcontext(close_db)
