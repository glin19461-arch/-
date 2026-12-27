import os
from datetime import datetime, timezone

import click
from flask.cli import with_appcontext
from werkzeug.security import generate_password_hash

from .db import get_db


@click.command("seed-demo")
@with_appcontext
def seed_demo():
    student_password = os.environ.get("LEAVE_SYSTEM_STUDENT_PASSWORD")
    admin_password = os.environ.get("LEAVE_SYSTEM_ADMIN_PASSWORD")
    if not student_password or not admin_password:
        raise click.ClickException(
            "Set LEAVE_SYSTEM_STUDENT_PASSWORD and LEAVE_SYSTEM_ADMIN_PASSWORD in .env first."
        )

    db = get_db()
    accounts = (
        ("student_demo", student_password, "示例学生", "student", "示例学院", "软件工程示例班"),
        ("admin", admin_password, "示例管理员", "admin", None, None),
    )
    for account, password, name, role, college, class_name in accounts:
        exists = db.execute("SELECT 1 FROM users WHERE account = ?", (account,)).fetchone()
        if exists:
            continue
        db.execute(
            """
            INSERT INTO users
                (account, password_hash, display_name, role, college, class_name, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (account, generate_password_hash(password), name, role, college, class_name,
             datetime.now(timezone.utc).isoformat()),
        )
    db.commit()
    click.echo("Local student and admin accounts are present; no request data was seeded.")


def init_app(app):
    app.cli.add_command(seed_demo)
