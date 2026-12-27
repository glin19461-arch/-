import secrets
import threading
import time
from functools import wraps

from flask import current_app, request, session

from .http import api_error


class LoginRateLimiter:
    def __init__(self):
        self._failures = {}
        self._lock = threading.Lock()

    def _window(self):
        return current_app.config["LOGIN_RATE_LIMIT_WINDOW_SECONDS"]

    def _max_attempts(self):
        return current_app.config["LOGIN_RATE_LIMIT_MAX_ATTEMPTS"]

    def _prune(self, now):
        window = self._window()
        expired = [key for key, value in self._failures.items() if now - value[0] >= window]
        for key in expired:
            del self._failures[key]

    def _retry_after_locked(self, key, now):
        failure = self._failures.get(key)
        if failure is None or failure[1] < self._max_attempts():
            return 0
        return max(1, int(failure[0] + self._window() - now + 0.999))

    def retry_after(self, key):
        now = time.monotonic()
        with self._lock:
            self._prune(now)
            return self._retry_after_locked(key, now)

    def record_failure(self, key):
        now = time.monotonic()
        with self._lock:
            self._prune(now)
            started, count = self._failures.get(key, (now, 0))
            self._failures[key] = (started, count + 1)
            return self._retry_after_locked(key, now)

    def reset(self, key):
        with self._lock:
            self._failures.pop(key, None)


def get_csrf_token():
    token = session.get("csrf_token")
    if not isinstance(token, str) or not token:
        token = secrets.token_urlsafe(32)
        session["csrf_token"] = token
    return token


def csrf_required(view):
    @wraps(view)
    def wrapped_view(*args, **kwargs):
        expected = session.get("csrf_token")
        provided = request.headers.get("X-CSRF-Token", "")
        if (
            not isinstance(expected, str)
            or not expected
            or not provided
            or not secrets.compare_digest(expected, provided)
        ):
            return api_error("csrf_failed", "安全校验失败，请刷新页面后重试。", 403)
        return view(*args, **kwargs)

    return wrapped_view


def login_key(account):
    return account.strip().casefold(), request.remote_addr or "unknown"


def rate_limited_response(retry_after):
    response = api_error("login_rate_limited", "尝试次数过多，请稍后再试。", 429)
    response.headers["Retry-After"] = str(retry_after)
    return response


def init_app(app):
    app.extensions["login_rate_limiter"] = LoginRateLimiter()

    @app.after_request
    def set_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        if app.config.get("PRODUCTION"):
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self'; "
                "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
                "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
            )
        return response
