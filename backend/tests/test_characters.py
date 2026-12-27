from datetime import datetime, timedelta, timezone

from werkzeug.security import check_password_hash

from app.db import get_db
from conftest import login


AVATAR = {"expression": "cheer", "outfit": "cape", "palette": "mint", "charm": "moon"}
PROFILE = {"account": "learner01", "password": "unit-test-123", "display_name": "测试学生", "avatar": AVATAR}


def test_student_only_registration_and_avatar_permissions(app, client, raw_client, user_factory):
    user_factory("teacher", role="admin")
    register = "/api/auth/register"
    assert raw_client.post(register, json=PROFILE).status_code == 403
    assert client.post(register, json={**PROFILE, "role": "admin"}).status_code == 400
    assert client.post(register, json={**PROFILE, "avatar": {}}).status_code == 400
    result = client.post(register, json=PROFILE)
    assert result.status_code == 201
    assert result.json["data"]["user"]["role"] == "student"
    assert result.json["data"]["user"]["avatar"] == AVATAR
    with app.app_context():
        row = get_db().execute("SELECT password_hash FROM users WHERE account='learner01'").fetchone()
        assert check_password_hash(row["password_hash"], PROFILE["password"])
    updated = {**AVATAR, "outfit": "sailor"}
    assert client.post("/api/auth/avatar", json={"avatar": updated}).status_code == 200
    assert client.get("/api/auth/me").json["data"]["user"]["avatar"] == updated
    client.post("/api/auth/logout")
    assert client.post(register, json=PROFILE).status_code == 409
    login(client, account="teacher")
    assert client.post("/api/auth/avatar", json={"avatar": AVATAR}).status_code == 403
    assert client.get("/api/admin/students").json["data"]["items"][0]["avatar"] == updated


def test_scene_follows_request_and_is_never_inferred_from_prose(client, user_factory):
    user_factory("teacher", role="admin")
    client.post("/api/auth/register", json=PROFILE)
    tomorrow = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=2)
    payload = {"reason": "因感冒请假休息", "start_at": tomorrow.isoformat(),
               "end_at": (tomorrow + timedelta(hours=4)).isoformat()}
    url = "/api/student/requests"
    assert client.post(url, json={**payload, "scene": "unknown"}).status_code == 400
    assert client.post(url, json=payload).json["data"]["request"]["scene"] is None
    ids = {}
    for scene in ("cold", "fever", "stomach", "travel", "overslept"):
        row = client.post(url, json={**payload, "scene": scene}).json["data"]["request"]
        assert row["scene"] == scene
        ids[scene] = row["id"]
    login(client, account="teacher")
    for scene, number in ids.items():
        detail = client.get(f"/api/admin/requests/{number}").json["data"]["request"]
        assert detail["scene"] == scene
        assert detail["avatar"] == AVATAR


def test_azurewing_round_trip_and_validation(client, user_factory):
    user_factory("teacher", role="admin")
    avatar = {"model": "V4-003", "wings": 100, "parts": {"B08": ["#ABCDEF", "gloss"]}}
    result = client.post("/api/auth/register", json={**PROFILE, "avatar": avatar})
    assert result.status_code == 201
    assert result.json["data"]["user"]["avatar"] == avatar
    for invalid in (
        {"model": "other"}, {"wings": True}, {"wings": -1}, {"wings": 101},
        {"parts": {"A28": ["#123abc", "matte"]}}, {"parts": {"A01": ["red", "metal"]}},
        {"parts": {"C01": ["#123456", "bad"]}}, {"parts": []}, {"extra": []},
    ):
        payload = {"avatar": {**avatar, **invalid}}
        assert client.post("/api/auth/avatar", json=payload).status_code == 400
    assert client.get("/api/auth/me").json["data"]["user"]["avatar"] == avatar
    updated = {**avatar, "wings": 35, "parts": {"C41": ["#334455", "metal"]}}
    assert client.post("/api/auth/avatar", json={"avatar": updated}).status_code == 200
    client.post("/api/auth/logout")
    login(client, account="teacher")
    assert client.get("/api/admin/students").json["data"]["items"][0]["avatar"] == updated


def test_only_the_selected_models_parts_are_accepted(client):
    client.post("/api/auth/register", json=PROFILE)
    for model, final, unknown in [
        ("V4-001", "C04", "C05"), ("V4-002", "C28", "C29"),
        ("V4-003", "C41", "C42"), ("V4-004", "C38", "C39"),
    ]:
        avatar = {"model": model, "wings": 42, "parts": {final: ["#334455", "matte"]}}
        assert client.post("/api/auth/avatar", json={"avatar": avatar}).status_code == 200
        bad = {**avatar, "parts": {unknown: ["#334455", "matte"]}}
        assert client.post("/api/auth/avatar", json={"avatar": bad}).status_code == 400
        assert client.get("/api/auth/me").json["data"]["user"]["avatar"] == avatar

