import re
import sqlite3
from datetime import datetime, timezone
from functools import wraps

from flask import Blueprint, current_app, g, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from .characters import decode_avatar, encode_avatar

from .db import get_db
from .http import api_error
from .security import (
    csrf_required,
    get_csrf_token,
    login_key,
    rate_limited_response,
)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def serialize_user(user):
    return {
        "id": user["id"],
        "account": user["account"],
        "display_name": user["display_name"],
        "role": user["role"],
        "college": user["college"],
        "class_name": user["class_name"],
        "avatar": decode_avatar(user["avatar"]),
    }


@bp.before_app_request
def load_logged_in_user():
    user_id = session.get("user_id")
    g.user = None
    if user_id is not None:
        g.user = get_db().execute(
            "SELECT * FROM users WHERE id = ?", (user_id,)
        ).fetchone()
        if g.user is None:
            session.clear()


@bp.post("/login")
@csrf_required
def login():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        payload = {}

    fields = {}
    account = payload.get("account")
    password = payload.get("password")
    if not isinstance(account, str) or not account.strip():
        fields["account"] = "请输入账号。"
    if not isinstance(password, str) or not password:
        fields["password"] = "请输入密码。"
    if fields:
        return api_error("validation_error", "登录信息不完整。", 400, fields)

    key = login_key(account)
    limiter = current_app.extensions["login_rate_limiter"]
    retry_after = limiter.retry_after(key)
    if retry_after:
        return rate_limited_response(retry_after)

    user = get_db().execute(
        "SELECT * FROM users WHERE account = ?", (account.strip(),)
    ).fetchone()
    if user is None or not check_password_hash(user["password_hash"], password):
        retry_after = limiter.record_failure(key)
        if retry_after:
            return rate_limited_response(retry_after)
        return api_error("invalid_credentials", "账号或密码错误。", 401)

    limiter.reset(key)
    session.clear()
    session["user_id"] = user["id"]
    session.permanent = True
    return jsonify({
        "ok": True,
        "data": {"user": serialize_user(user), "csrf_token": get_csrf_token()},
    })


@bp.post("/logout")
@csrf_required
def logout():
    session.clear()
    return jsonify({
        "ok": True,
        "data": {"message": "已退出登录。", "csrf_token": get_csrf_token()},
    })


@bp.get("/me")
def me():
    user = serialize_user(g.user) if g.user is not None else None
    return jsonify({
        "ok": True,
        "data": {"user": user, "csrf_token": get_csrf_token()},
    })


def role_required(role):
    def decorator(view):
        @wraps(view)
        def wrapped_view(*args, **kwargs):
            if g.get("user") is None:
                return api_error("unauthorized", "请先登录。", 401)
            if g.user["role"] != role:
                return api_error("forbidden", "当前身份无权执行此操作。", 403)
            return view(*args, **kwargs)
        return wrapped_view
    return decorator


@bp.post("/register")
@csrf_required
def register_student():
    if g.user is not None:
        return api_error("already_signed_in", "请先退出当前账号。", 409)
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or data.get("role", "student") != "student":
        return api_error("validation_error", "只允许注册学生账号。", 400)
    account = data.get("account")
    name = data.get("display_name")
    password = data.get("password")
    if not isinstance(account, str) or not re.fullmatch(r"[A-Za-z0-9_-]{3,32}", account):
        return api_error("validation_error", "学号需为 3–32 位字母、数字、下划线或短横线。", 400)
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 30:
        return api_error("validation_error", "姓名需为 1–30 个字符。", 400)
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        return api_error("validation_error", "密码需为 8–128 个字符。", 400)
    school = []
    for key, label in (("college", "学院"), ("class_name", "班级")):
        value = data.get(key)
        if value is None:
            school.append(None)
        elif not isinstance(value, str) or len(value.strip()) > 40:
            return api_error("validation_error", f"{label}请填写 40 个字以内的名称。", 400)
        else:
            school.append(value.strip() or None)
    avatar = encode_avatar(data.get("avatar"))
    db = get_db()
    try:
        with db:
            result = db.execute(
                """INSERT INTO users (account, display_name, password_hash, role, avatar, college, class_name, created_at)
                   VALUES (?, ?, ?, 'student', ?, ?, ?, ?)""",
                (account, name.strip(), generate_password_hash(password), avatar, *school,
                 datetime.now(timezone.utc).isoformat()),
            )
    except sqlite3.IntegrityError:
        return api_error("account_exists", "该学号已注册，请直接登录。", 409)
    user = db.execute("SELECT * FROM users WHERE id = ?", (result.lastrowid,)).fetchone()
    session.clear()
    session["user_id"] = user["id"]
    session.permanent = True
    return jsonify({"ok": True, "data": {
        "user": serialize_user(user), "csrf_token": get_csrf_token(),
    }}), 201


@bp.post("/avatar")
@role_required("student")
@csrf_required
def update_avatar():
    data = request.get_json(silent=True)
    avatar = encode_avatar(data.get("avatar") if isinstance(data, dict) else None)
    db = get_db()
    with db:
        db.execute("UPDATE users SET avatar = ? WHERE id = ?", (avatar, g.user["id"]))
    user = db.execute("SELECT * FROM users WHERE id = ?", (g.user["id"],)).fetchone()
    return jsonify({"ok": True, "data": {"user": serialize_user(user)}})
