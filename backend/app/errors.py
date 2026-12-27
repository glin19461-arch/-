from .http import api_error


class StateConflict(Exception):
    pass


class RequestNotFound(Exception):
    pass


class ValidationError(Exception):
    def __init__(self, fields):
        super().__init__("Request validation failed.")
        self.fields = fields


def register_error_handlers(app):
    @app.errorhandler(StateConflict)
    def handle_state_conflict(_error):
        return api_error("invalid_state", "该申请已处理，请刷新后查看最新状态。", 409)

    @app.errorhandler(RequestNotFound)
    def handle_request_not_found(_error):
        return api_error("not_found", "请假申请不存在。", 404)

    @app.errorhandler(ValidationError)
    def handle_validation_error(error):
        return api_error("validation_error", "请检查提交的信息。", 400, error.fields)
