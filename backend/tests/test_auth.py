from conftest import login


def test_anonymous_me_returns_null_user(client):
    response = client.get("/api/auth/me")
    assert response.status_code == 200
    body = response.get_json()
    assert body["ok"] is True and body["data"]["user"] is None
    assert len(body["data"]["csrf_token"]) >= 32


def test_login_me_and_logout_use_a_persistent_cookie_session(client, user_factory):
    user_factory()

    response = login(client)
    assert response.status_code == 200
    user = response.get_json()["data"]["user"]
    assert user["account"] == "student_demo"
    assert user["role"] == "student"
    assert "password" not in user and "password_hash" not in user
    assert "HttpOnly" in response.headers["Set-Cookie"]
    assert "SameSite=Lax" in response.headers["Set-Cookie"]

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.get_json()["data"]["user"]["id"] == user["id"]

    logout = client.post("/api/auth/logout")
    assert logout.status_code == 200
    assert client.get("/api/auth/me").get_json()["data"]["user"] is None


def test_wrong_password_and_unknown_account_have_identical_errors(client, user_factory):
    user_factory()
    wrong_password = login(client, password="WrongPassword1!")
    unknown_account = login(client, account="nobody", password="WrongPassword1!")

    assert wrong_password.status_code == unknown_account.status_code == 401
    assert wrong_password.get_json() == unknown_account.get_json()
    assert wrong_password.get_json()["error"]["code"] == "invalid_credentials"
    assert "student_demo" not in wrong_password.get_json()["error"]["message"]


def test_login_validates_json_fields(client):
    response = client.post("/api/auth/login", json={})
    assert response.status_code == 400
    body = response.get_json()
    assert body["ok"] is False
    assert body["error"]["code"] == "validation_error"
    assert set(body["error"]["fields"]) == {"account", "password"}
