from flask import jsonify


def api_error(code, message, status, fields=None):
    error = {"code": code, "message": message}
    if fields is not None:
        error["fields"] = fields
    response = jsonify({"ok": False, "error": error})
    response.status_code = status
    return response
