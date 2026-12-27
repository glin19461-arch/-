from flask import Blueprint, jsonify

from ..db import get_db

bp = Blueprint("health", __name__, url_prefix="/api")


@bp.get("/health")
def health_check():
    get_db().execute("SELECT 1").fetchone()
    return jsonify({
        "ok": True,
        "data": {
            "service": "leave-system-api",
            "database": "connected",
        },
    })
