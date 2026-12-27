from pathlib import Path

from flask import Blueprint, current_app, send_from_directory
from werkzeug.exceptions import NotFound

from .http import api_error

bp = Blueprint("frontend", __name__)


@bp.get("/", defaults={"path": "index.html"})
@bp.get("/<path:path>")
def serve_frontend(path):
    if path == "api" or path.startswith("api/"):
        return api_error("not_found", "接口不存在。", 404)

    dist = current_app.config["FRONTEND_DIST"]
    try:
        return send_from_directory(dist, path)
    except NotFound:
        if Path(path).suffix:
            return api_error("not_found", "静态资源不存在。", 404)
        return send_from_directory(dist, "index.html")
