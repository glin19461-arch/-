from datetime import datetime

from flask import Blueprint, jsonify, request

from ..auth import role_required
from ..characters import decode_avatar
from ..db import get_db
from ..services.requests import PRODUCT_TIMEZONE

bp = Blueprint("roster", __name__, url_prefix="/api/admin")


@bp.get("/students")
@role_required("admin")
def students():
    # Request windows are campus-local wall times. End is exclusive.
    now = datetime.now(PRODUCT_TIMEZONE).replace(tzinfo=None).isoformat()
    rows = get_db().execute(
        """
        SELECT u.id, u.display_name, u.account, u.college, u.class_name, u.avatar,
               MAX(CASE WHEN r.status = 'approved'
                        AND julianday(r.start_at) <= julianday(:now)
                        AND julianday(:now) < julianday(r.end_at)
                        THEN r.id END) AS active_id,
               MAX(CASE WHEN r.status = 'pending' THEN r.id END) AS pending_id,
               GROUP_CONCAT(CASE WHEN r.status = 'pending' THEN r.id END) AS pending_ids,
               MAX(r.id) AS latest_id
        FROM users AS u
        LEFT JOIN leave_requests AS r ON r.student_id = u.id
        WHERE u.role = 'student'
        GROUP BY u.id
        ORDER BY u.id
        """,
        {"now": now},
    )
    items = [dict(row, avatar=decode_avatar(row["avatar"])) for row in rows]
    for item in items:
        ids = item["pending_ids"]
        item["pending_ids"] = sorted(map(int, ids.split(",")), reverse=True) if ids else []
    response = jsonify({"ok": True, "data": {"items": items}})
    response.cache_control.no_store = True
    # Avoid transferring the full set of painted parts on an unchanged roster.
    response.add_etag()
    return response.make_conditional(request)
