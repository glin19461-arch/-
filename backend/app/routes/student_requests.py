from flask import Blueprint, g, jsonify, request

from ..auth import role_required
from ..http import api_error
from ..security import csrf_required
from ..services.requests import (
    create_student_request,
    get_owned_request,
    list_student_requests,
    serialize_request,
)

bp = Blueprint("student_requests", __name__, url_prefix="/api/student/requests")


@bp.get("")
@role_required("student")
def list_requests():
    data = list_student_requests(g.user["id"], request.args)
    return jsonify({"ok": True, "data": data})


@bp.post("")
@role_required("student")
@csrf_required
def create_request():
    leave_request = create_student_request(g.user["id"], request.get_json(silent=True))
    return jsonify({
        "ok": True,
        "data": {"request": serialize_request(leave_request)},
    }), 201


@bp.get("/<int:request_id>")
@role_required("student")
def get_request(request_id):
    leave_request = get_owned_request(request_id, g.user["id"])
    if leave_request is None:
        return api_error("not_found", "未找到该请假申请。", 404)
    return jsonify({
        "ok": True,
        "data": {"request": serialize_request(leave_request)},
    })
