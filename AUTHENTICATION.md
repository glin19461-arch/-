# 假条 · 账号、会话与权限

本文对应 [LeaveNote 源码包](https://github.com/glin19461-arch/mecha-leave-system/archive/refs/heads/main.zip) 内的路径。正式模式使用 Flask 签名会话 Cookie 和 CSRF 令牌。用户在登录页选择的目镜决定进入哪个界面，服务端根据数据库中的角色授权。系统没有 JWT、Bearer token 或单独的刷新令牌。

## 一个申请的完整路径

```mermaid
sequenceDiagram
    participant W as Vue 页面
    participant F as Flask
    participant D as SQLite
    W->>F: GET /api/auth/me
    F-->>W: 当前用户或 null、CSRF 令牌、会话 Cookie
    W->>F: POST /api/auth/login，账号、密码、Cookie、CSRF 请求头
    F->>D: 按账号查找用户
    D-->>F: 用户记录及密码哈希
    F-->>W: 验证通过后返回用户资料、新会话和新令牌
    W->>F: POST /api/student/requests，Cookie 和 CSRF 请求头
    F->>D: 以会话用户 ID 创建申请
    F-->>W: 申请详情
    W->>F: POST /api/auth/logout，Cookie 和 CSRF 请求头
    F-->>W: 清除身份并发放匿名令牌
```

1. **打开页面**　`frontend/src/router.js` 的导航守卫调用 `stores/session.js` 中的 `initializeSession()`。多处同时初始化时共用一次请求。刷新后通过 `GET /api/auth/me` 恢复用户和令牌。匿名用户也能拿到 CSRF 令牌，用于下一次登录或注册。
2. **登录或注册**　`frontend/src/api/auth.js` 提交账号和密码。后端 `backend/app/auth.py` 用参数化查询查找用户，并用 `check_password_hash` 验证。注册仅限匿名访客创建学生账号，密码 8–128 个字符，成功后直接登录。注册不核验学籍。选错目镜时，`views/LoginPage.vue` 发现返回角色不匹配会调用退出接口。
3. **读取身份**　`load_logged_in_user()` 在每个请求前按会话中的用户 ID 重新查库，把记录放进 `g.user`。账号不存在时清空会话。返回给前端的用户资料经过 `serialize_user()` 筛选，不含密码哈希。
4. **授权**　学生和管理员分别用自己的会话。见 `backend/app/routes/student_requests.py`、`admin_requests.py`、`roster.py` 与 `backend/app/services/requests.py`。学生只能读取自己的申请。管理员审批使用当前管理员的 ID，写入时还检查申请状态。管理员申请接口对带 Origin 的写请求另做来源检查。
5. **退出**　服务端清空会话并返回新的匿名 CSRF 令牌。前端 `endSession()` 在 finally 中清除页面用户状态。如果退出请求因断网失败，服务器未必收到退出请求，浏览器仍可能持有有效 Cookie。恢复连接后应重新确认登录状态。

## 凭证与令牌分别存在哪里

| 数据 | 保存和传递方式 |
| --- | --- |
| 密码 | 登录及注册以 JSON 请求体传输。SQLite 的 `users.password_hash` 保存 Werkzeug `generate_password_hash` 的输出。桌面首次创建管理员也走哈希流程。 |
| 会话 Cookie | Flask 默认签名 Cookie 保存用户 ID、CSRF 令牌和会话标记。签名用于识别篡改，内容没有加密。Web 版名为 `leave_system_session`，桌面版名为 `leave_note_desktop`。HttpOnly，SameSite=Lax。永久会话配置为 8 小时，默认随请求续期。 |
| CSRF 令牌 | `backend/app/security.py` 使用 `secrets.token_urlsafe(32)` 生成，在会话中保存。浏览器从 JSON 响应获得副本，在 `frontend/src/api/client.js` 的模块变量中保留，不写入 localStorage。登录、注册成功和退出均会轮换。 |
| 签名密钥 | 源码启动使用环境变量 `LEAVE_SYSTEM_SECRET_KEY`，首次运行 `scripts/setup.ps1` 可在本机生成。桌面版在当前用户的 `%LOCALAPPDATA%\LeaveNote\session.key` 生成并复用独立密钥。不要分发该文件、.env 或数据库备份。 |

下列片段对应前端请求封装和后端登录处理，省略了错误分支。Cookie 由浏览器自动携带。令牌单独放入写请求头，不能单凭它登录。

```js
// frontend/src/api/client.js
credentials: 'same-origin',
headers: {
  ...(isWrite && csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
}
```

```python
# backend/app/auth.py，密码校验通过后
session.clear()
session["user_id"] = user["id"]
session.permanent = True
# 响应调用 get_csrf_token() 生成新令牌
```

`csrf_required` 用 `secrets.compare_digest` 比较请求头与会话中的令牌。学生提交申请与管理员审批同时要求身份、角色和 CSRF 校验。前端页面守卫只负责导航。

## 常见响应

- **401**　凭证错误，或调用受保护接口时尚未登录。
- **403**　角色不符，或请求未通过安全校验。若错误码为 `csrf_failed`，刷新页面获取最新会话，再检查操作状态。
- **409**　例如学号重复、已登录时注册，或同一申请已处理。
- **429**　默认按规范化账号与来源 IP 组合计数，900 秒内累计 5 次失败触发限流，按 `Retry-After` 等待。成功登录会清除对应计数。计数保存在服务进程内。

## 运行边界

- 桌面「免登录演示」由 `backend/desktop/server.py` 的 `showcase_app` 提供，只绑定本机，不挂载业务写接口。开发预览和独立演示构建通过 `frontend/src/preview.js`、`data/previewApi.js` 操作示例数据。正式构建不开放预览身份。
- 「本机使用」和「局域网共享」使用正式数据库，首次设置管理员 admin 密码，长度 10–128 个字符。桌面共享使用明文 HTTP，Secure 关闭。仅在可信内网使用测试资料，不能作为公网部署。
- Web 部署需提供 HTTPS，并设置 `LEAVE_SYSTEM_SECURE_COOKIE=1`。Cookie 签名与密码哈希不能保护明文 HTTP 传输。服务端没有集中撤销已签发 Cookie 的会话表。
- 更多说明见源码中的 `docs/api.md`、`backend/app/config.py`。相关测试文件包括 `backend/tests/test_auth.py`、`test_security.py`、`test_authorization.py`、`test_desktop.py` 与 `frontend/src/api/client.test.js`。
