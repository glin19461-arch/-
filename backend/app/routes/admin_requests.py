from urllib.parse import urlparse

from flask import Blueprint, g, jsonify, request

from ..auth import role_required
from ..http import api_error
from ..security import csrf_required
from ..services.requests import (
    decide_admin_request,
    get_admin_request,
    list_admin_requests,
    serialize_admin_request,
)

bp = Blueprint("admin_requests", __name__, url_prefix="/api/admin/requests")


@bp.before_request
def protect_request_origin():
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return None
    origin = request.headers.get("Origin")
    if not origin:
        return None
    expected = urlparse(request.host_url)
    actual = urlparse(origin)
    if (actual.scheme, actual.netloc) != (expected.scheme, expected.netloc):
        return api_error("invalid_origin", "请求来源未通过校验。", status=403)
    return None


@bp.get("")
@role_required("admin")
def list_requests():
    return jsonify({"ok": True, "data": list_admin_requests(request.args)})


@bp.get("/<int:request_id>")
@role_required("admin")
def get_request(request_id):
    row = get_admin_request(request_id)
    if row is None:
        return api_error("not_found", "请假申请不存在。", status=404)
    return jsonify({"ok": True, "data": {"request": serialize_admin_request(row)}})


@bp.post("/<int:request_id>/decision")
@role_required("admin")
@csrf_required
def decide_request(request_id):
    payload = request.get_json(silent=True)
    row = decide_admin_request(request_id, g.user["id"], payload)
    return jsonify({"ok": True, "data": {"request": serialize_admin_request(row)}})
