import os
from datetime import timedelta


def configure(app):
    app.config.from_mapping(
        SECRET_KEY=os.environ.get("LEAVE_SYSTEM_SECRET_KEY"),
        DATABASE=os.path.join(app.instance_path, "leave-system.sqlite3"),
        SESSION_COOKIE_NAME="leave_system_session",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.environ.get("LEAVE_SYSTEM_SECURE_COOKIE") == "1",
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
        PRODUCTION=os.environ.get("LEAVE_SYSTEM_PRODUCTION") == "1",
        LOGIN_RATE_LIMIT_MAX_ATTEMPTS=int(
            os.environ.get("LEAVE_SYSTEM_LOGIN_MAX_ATTEMPTS", "5")
        ),
        LOGIN_RATE_LIMIT_WINDOW_SECONDS=int(
            os.environ.get("LEAVE_SYSTEM_LOGIN_WINDOW_SECONDS", "900")
        ),
        JSON_SORT_KEYS=False,
    )
