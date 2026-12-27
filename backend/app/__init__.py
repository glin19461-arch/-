from pathlib import Path

from dotenv import load_dotenv
from flask import Flask

from . import config, db, errors, frontend, security, seed
from .auth import bp as auth_bp
from .routes.admin_requests import bp as admin_requests_bp
from .routes.health import bp as health_bp
from .routes.roster import bp as roster_bp
from .routes.student_requests import bp as student_requests_bp


def create_app(test_config=None, *, instance_path=None):
    project_root = Path(__file__).resolve().parents[2]
    if instance_path is None:
        load_dotenv(project_root / ".env")

    app = Flask(__name__, instance_relative_config=True, instance_path=instance_path)
    config.configure(app)
    if test_config:
        app.config.from_mapping(test_config)
    app.config.setdefault("FRONTEND_DIST", str(project_root / "frontend" / "dist"))

    if not app.config.get("SECRET_KEY"):
        raise RuntimeError(
            "LEAVE_SYSTEM_SECRET_KEY is required; copy .env.example to .env first."
        )

    Path(app.instance_path).mkdir(parents=True, exist_ok=True)
    db.init_app(app)
    seed.init_app(app)
    security.init_app(app)
    errors.register_error_handlers(app)
    app.register_blueprint(auth_bp)
    app.register_blueprint(health_bp)
    app.register_blueprint(roster_bp)
    app.register_blueprint(student_requests_bp)
    app.register_blueprint(admin_requests_bp)
    if app.config.get("PRODUCTION"):
        app.register_blueprint(frontend.bp)

    with app.app_context():
        db.init_db()

    return app
