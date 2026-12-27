from datetime import datetime, timedelta, timezone

from ..characters import SCENES, decode_avatar
from ..db import get_db
from ..errors import RequestNotFound, StateConflict, ValidationError

STATUSES = ("pending", "approved", "rejected")
PRODUCT_TIMEZONE = timezone(timedelta(hours=8))


def serialize_request(leave_request):
    return {
        "id": leave_request["id"],
        "student_id": leave_request["student_id"],
        "reason": leave_request["reason"],
        "scene": leave_request["scene"],
        "start_at": leave_request["start_at"],
        "end_at": leave_request["end_at"],
        "status": leave_request["status"],
        "submit_at": leave_request["submit_at"],
        "reviewer_id": leave_request["reviewer_id"],
        "review_comment": leave_request["review_comment"],
        "reviewed_at": leave_request["reviewed_at"],
        "reviewer_name": (
            leave_request["reviewer_name"]
            if "reviewer_name" in leave_request.keys() else None
        ),
        "created_at": leave_request["created_at"],
        "updated_at": leave_request["updated_at"],
    }


def parse_local_datetime(value):
    if not isinstance(value, str) or "T" not in value:
        raise ValueError()
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is not None:
        raise ValueError()
    return parsed


def validate_new_request(payload):
    if not isinstance(payload, dict):
        payload = {}
    fields = {}
    scene = payload.get("scene")
    if scene is not None and scene not in SCENES:
        fields["scene"] = "未知的角色状态。"
    reason = payload.get("reason")
    if not isinstance(reason, str) or not 5 <= len(reason.strip()) <= 500:
        fields["reason"] = "请假事由需为 5～500 个字符。"

    parsed = {}
    for field in ("start_at", "end_at"):
        try:
            parsed[field] = parse_local_datetime(payload.get(field))
        except (TypeError, ValueError):
            fields[field] = "请输入有效的本地日期时间。"
    if "start_at" not in fields and "end_at" not in fields:
        now = datetime.now(PRODUCT_TIMEZONE).replace(tzinfo=None)
        if parsed["start_at"] < now:
            fields["start_at"] = "开始时间不能早于当前时间。"
        if parsed["end_at"] <= parsed["start_at"]:
            fields["end_at"] = "结束时间必须晚于开始时间。"

    if fields:
        raise ValidationError(fields)
    return {
        "reason": reason.strip(),
        "scene": scene,
        "start_at": payload["start_at"],
        "end_at": payload["end_at"],
    }


def create_student_request(student_id, payload):
    values = validate_new_request(payload)
    now = datetime.now(timezone.utc).isoformat()
    db = get_db()
    cursor = db.execute(
        """
        INSERT INTO leave_requests
            (student_id, reason, start_at, end_at, status, submit_at, created_at, updated_at, scene)
        VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)
        """,
        (student_id, values["reason"], values["start_at"], values["end_at"], now, now, now, values["scene"]),
    )
    db.commit()
    return get_owned_request(cursor.lastrowid, student_id)


def list_student_requests(student_id, args):
    fields = {}
    status = args.get("status")
    if status is not None and status not in STATUSES:
        fields["status"] = "未知的申请状态。"
    keyword = args.get("keyword", "").strip()
    if len(keyword) > 100:
        fields["keyword"] = "关键词不能超过 100 个字符。"

    pagination = {}
    for name, default, maximum in (("page", 1, None), ("page_size", 20, 100)):
        try:
            value = int(args.get(name, default))
            if value < 1 or (maximum is not None and value > maximum):
                raise ValueError()
            pagination[name] = value
        except (TypeError, ValueError):
            fields[name] = "分页参数超出有效范围。"
    if fields:
        raise ValidationError(fields)

    filters = ["student_id = ?"]
    parameters = [student_id]
    if status:
        filters.append("status = ?")
        parameters.append(status)
    if keyword:
        filters.append("(reason LIKE ? OR CAST(id AS TEXT) LIKE ?)")
        parameters.extend((f"%{keyword}%", f"%{keyword}%"))
    where = " AND ".join(filters)
    db = get_db()
    total = db.execute(
        f"SELECT COUNT(*) FROM leave_requests WHERE {where}", parameters
    ).fetchone()[0]
    offset = (pagination["page"] - 1) * pagination["page_size"]
    rows = db.execute(
        f"""
        SELECT * FROM leave_requests WHERE {where}
        ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?
        """,
        (*parameters, pagination["page_size"], offset),
    ).fetchall()
    counts = {status_name: 0 for status_name in STATUSES}
    for row in db.execute(
        "SELECT status, COUNT(*) AS count FROM leave_requests WHERE student_id = ? GROUP BY status",
        (student_id,),
    ):
        counts[row["status"]] = row["count"]
    return {
        "items": [serialize_request(row) for row in rows],
        "pagination": {
            **pagination,
            "total": total,
            "total_pages": (total + pagination["page_size"] - 1) // pagination["page_size"],
        },
        "counts": {"all": sum(counts.values()), **counts},
    }


def get_owned_request(request_id, student_id):
    return get_db().execute(
        """
        SELECT leave_requests.*, reviewer.display_name AS reviewer_name
        FROM leave_requests
        LEFT JOIN users AS reviewer ON reviewer.id = leave_requests.reviewer_id
        WHERE leave_requests.id = ? AND leave_requests.student_id = ?
        """,
        (request_id, student_id),
    ).fetchone()


def ensure_pending(leave_request):
    if leave_request is None or leave_request["status"] != "pending":
        raise StateConflict()


ADMIN_REQUEST_SELECT = """
SELECT leave_requests.*,
       student.id AS student_user_id,
       student.account AS student_account,
       student.display_name AS student_display_name,
       student.college AS student_college,
       student.class_name AS student_class_name,
       student.avatar AS student_avatar,
       reviewer.account AS reviewer_account,
       reviewer.display_name AS reviewer_display_name
FROM leave_requests
JOIN users AS student ON student.id = leave_requests.student_id
LEFT JOIN users AS reviewer ON reviewer.id = leave_requests.reviewer_id
"""


def serialize_admin_request(row):
    reviewer = None
    if row["reviewer_id"] is not None:
        reviewer = {
            "id": row["reviewer_id"],
            "account": row["reviewer_account"],
            "display_name": row["reviewer_display_name"],
        }
    return {
        **serialize_request(row),
        "avatar": decode_avatar(row["student_avatar"]),
        "student": {
            "id": row["student_user_id"],
            "account": row["student_account"],
            "display_name": row["student_display_name"],
            "college": row["student_college"],
            "class_name": row["student_class_name"],
        },
        "reviewer": reviewer,
    }


def get_admin_request(request_id):
    return get_db().execute(
        f"{ADMIN_REQUEST_SELECT} WHERE leave_requests.id = ?", (request_id,)
    ).fetchone()


def list_admin_requests(args):
    fields = {}
    status = args.get("status")
    if status is not None and status not in STATUSES:
        fields["status"] = "未知的申请状态。"
    keyword = args.get("keyword", "").strip()
    if len(keyword) > 100:
        fields["keyword"] = "关键词不能超过 100 个字符。"
    pagination = {}
    for name, default, maximum in (("page", 1, None), ("page_size", 20, 100)):
        try:
            value = int(args.get(name, default))
            if value < 1 or (maximum is not None and value > maximum):
                raise ValueError()
            pagination[name] = value
        except (TypeError, ValueError):
            fields[name] = "分页参数超出有效范围。"
    if fields:
        raise ValidationError(fields)

    filters = ["1 = 1"]
    parameters = []
    if status:
        filters.append("leave_requests.status = ?")
        parameters.append(status)
    if keyword:
        filters.append(
            "(leave_requests.reason LIKE ? OR CAST(leave_requests.id AS TEXT) LIKE ? "
            "OR student.account LIKE ? OR student.display_name LIKE ?)"
        )
        parameters.extend((f"%{keyword}%",) * 4)
    where = " AND ".join(filters)
    db = get_db()
    total = db.execute(
        f"""
        SELECT COUNT(*) FROM leave_requests
        JOIN users AS student ON student.id = leave_requests.student_id
        WHERE {where}
        """,
        parameters,
    ).fetchone()[0]
    rows = db.execute(
        f"""
        {ADMIN_REQUEST_SELECT}
        WHERE {where}
        ORDER BY leave_requests.created_at DESC, leave_requests.id DESC
        LIMIT ? OFFSET ?
        """,
        (
            *parameters,
            pagination["page_size"],
            (pagination["page"] - 1) * pagination["page_size"],
        ),
    ).fetchall()
    counts = {status_name: 0 for status_name in STATUSES}
    for row in db.execute(
        "SELECT status, COUNT(*) AS count FROM leave_requests GROUP BY status"
    ):
        counts[row["status"]] = row["count"]
    return {
        "items": [serialize_admin_request(row) for row in rows],
        "pagination": {
            **pagination,
            "total": total,
            "total_pages": (total + pagination["page_size"] - 1) // pagination["page_size"],
        },
        "counts": {"all": sum(counts.values()), **counts},
    }


def decide_admin_request(request_id, reviewer_id, payload):
    if not isinstance(payload, dict):
        payload = {}
    fields = {}
    decision = payload.get("decision")
    if decision not in {"approved", "rejected"}:
        fields["decision"] = "审批决定仅支持通过或驳回。"
    comment = payload.get("comment")
    if comment is None and decision == "approved":
        comment = ""
    if not isinstance(comment, str):
        fields["comment"] = "驳回申请时必须填写审批意见。"
    else:
        comment = comment.strip()
        if decision == "rejected" and not comment:
            fields["comment"] = "驳回申请时必须填写审批意见。"
        if len(comment) > 500:
            fields["comment"] = "审批意见不能超过 500 个字符。"
    if fields:
        raise ValidationError(fields)

    db = get_db()
    try:
        db.execute("BEGIN IMMEDIATE")
        row = get_admin_request(request_id)
        if row is None:
            raise RequestNotFound()
        ensure_pending(row)
        now = datetime.now(timezone.utc).isoformat()
        cursor = db.execute(
            """
            UPDATE leave_requests
            SET status = ?, reviewer_id = ?, review_comment = ?, reviewed_at = ?, updated_at = ?
            WHERE id = ? AND status = 'pending'
            """,
            (decision, reviewer_id, comment, now, now, request_id),
        )
        if cursor.rowcount != 1:
            raise StateConflict()
        db.commit()
    except Exception:
        db.rollback()
        raise
    return get_admin_request(request_id)
