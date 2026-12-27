from conftest import login


def test_optional_school_details_and_roster_etags(client, user_factory):
    user_factory("moderator", role="admin")
    login(client, account="moderator")
    url = "/api/admin/students"
    before = client.get(url)
    assert before.status_code == 200
    assert before.headers.get("ETag")
    old = {"If-None-Match": before.headers["ETag"]}
    assert client.get(url, headers=old).status_code == 304
    client.post("/api/auth/logout")
    register = "/api/auth/register"
    profile = {
        "display_name": "陆未晞", "account": "learner04", "password": "MockPasswordOnly",
        "avatar": {"model":"V4-003","wings":84,"parts":{}},
        "college": "   设计学院  ", "class_name": "媒体 02 班",
    }
    for invalid in ({"college": "A"*41}, {"class_name": ["班级"]}):
        assert client.post(register, json={**profile, **invalid}).status_code == 400
    created = client.post(register, json=profile)
    assert created.status_code == 201
    user = created.json["data"]["user"]
    assert user["class_name"] == "媒体 02 班"
    assert user["college"] == "设计学院"
    assert client.get(url, headers=old).status_code == 403
    client.post("/api/auth/logout")
    login(client, account="moderator")
    updated = client.get(url, headers=old)
    assert updated.status_code == 200
    assert before.headers["ETag"] != updated.headers["ETag"]
    assert updated.json["data"]["items"][0]["class_name"] == user["class_name"]
