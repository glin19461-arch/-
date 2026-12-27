from datetime import datetime, timedelta


def csrf_token(client):
    response = client.get("/api/auth/me")
    assert response.status_code == 200
    token = response.get_json()["data"]["csrf_token"]
    assert len(token) >= 32
    return token


def login_with_csrf(client, account="student_demo", password="CorrectHorse1!"):
    return client.post(
        "/api/auth/login",
        json={"account": account, "password": password},
        headers={"X-CSRF-Token": csrf_token(client)},
    )


def test_me_issues_csrf_and_login_rejects_missing_or_invalid_token(raw_client, user_factory):
    user_factory()
    payload = {"account": "student_demo", "password": "CorrectHorse1!"}

    missing = raw_client.post("/api/auth/login", json=payload)
    invalid = raw_client.post(
        "/api/auth/login", json=payload, headers={"X-CSRF-Token": "invalid"}
    )
    assert missing.status_code == invalid.status_code == 403
    assert missing.get_json()["error"]["code"] == "csrf_failed"

    success = login_with_csrf(raw_client)
    assert success.status_code == 200
    assert success.get_json()["data"]["csrf_token"] != "invalid"
    assert "csrf_token" not in success.get_json()["data"]["user"]


def test_logout_and_business_writes_require_csrf(raw_client, user_factory):
    user_factory()
    user_factory(account="admin", role="admin", password="AdminTest1!")

    assert login_with_csrf(raw_client).status_code == 200
    student_write = raw_client.post("/api/student/requests", json={})
    logout = raw_client.post("/api/auth/logout")
    assert student_write.status_code == logout.status_code == 403
    assert student_write.get_json()["error"]["code"] == "csrf_failed"

    assert login_with_csrf(raw_client, "admin", "AdminTest1!").status_code == 200
    admin_write = raw_client.post("/api/admin/requests/1/decision", json={})
    assert admin_write.status_code == 403
    assert admin_write.get_json()["error"]["code"] == "csrf_failed"


def test_valid_csrf_allows_logout_and_student_create(raw_client, user_factory):
    user_factory()
    assert login_with_csrf(raw_client).status_code == 200
    start = datetime.now() + timedelta(days=2)
    created = raw_client.post(
        "/api/student/requests",
        json={
            "reason": "安全测试：参加专业实践并按时返校。",
            "start_at": start.strftime("%Y-%m-%dT%H:%M"),
            "end_at": (start + timedelta(hours=8)).strftime("%Y-%m-%dT%H:%M"),
        },
        headers={"X-CSRF-Token": csrf_token(raw_client)},
    )
    assert created.status_code == 201

    logout = raw_client.post(
        "/api/auth/logout", headers={"X-CSRF-Token": csrf_token(raw_client)}
    )
    assert logout.status_code == 200
    assert logout.get_json()["data"]["csrf_token"]


def test_login_rate_limit_returns_429_and_retry_after(app, raw_client, user_factory):
    app.config.update(LOGIN_RATE_LIMIT_MAX_ATTEMPTS=3, LOGIN_RATE_LIMIT_WINDOW_SECONDS=60)
    user_factory()

    for _ in range(2):
        assert login_with_csrf(raw_client, password="WrongPassword1!").status_code == 401
    limited = login_with_csrf(raw_client, password="WrongPassword1!")
    assert limited.status_code == 429
    assert limited.get_json()["error"]["code"] == "login_rate_limited"
    assert int(limited.headers["Retry-After"]) > 0
    assert "student_demo" not in limited.get_json()["error"]["message"]
    assert login_with_csrf(raw_client).status_code == 429


def test_successful_login_clears_failure_count(app, raw_client, user_factory):
    app.config.update(LOGIN_RATE_LIMIT_MAX_ATTEMPTS=2, LOGIN_RATE_LIMIT_WINDOW_SECONDS=60)
    user_factory()

    assert login_with_csrf(raw_client, password="WrongPassword1!").status_code == 401
    assert login_with_csrf(raw_client).status_code == 200
    assert login_with_csrf(raw_client, password="WrongPassword1!").status_code == 401
    assert login_with_csrf(raw_client).status_code == 200


def test_api_security_headers(client):
    response = client.get("/api/health")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert "Content-Security-Policy" not in response.headers


def test_production_serves_spa_assets_and_json_api_404(tmp_path):
    from app import create_app

    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<main>production-shell</main>", encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log('ok')", encoding="utf-8")
    application = create_app({
        "TESTING": True,
        "PRODUCTION": True,
        "SECRET_KEY": "production-test-only",
        "DATABASE": str(tmp_path / "production.sqlite3"),
        "FRONTEND_DIST": str(dist),
    })
    client = application.test_client()

    for path in ("/", "/student/requests/7"):
        response = client.get(path)
        assert response.status_code == 200
        assert b"production-shell" in response.data
        assert "default-src 'self'" in response.headers["Content-Security-Policy"]
    assert client.get("/assets/app.js").data == b"console.log('ok')"

    missing = client.get("/api/does-not-exist")
    assert missing.status_code == 404
    assert missing.is_json
    assert missing.get_json()["error"]["code"] == "not_found"
    assert client.get("/assets/missing.js").status_code == 404
