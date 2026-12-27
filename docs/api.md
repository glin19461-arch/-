# 核心接口约定

## 学生注册与星灵

- `POST /api/auth/register` 仅允许匿名访客注册学生。提交 `account`（3–32 位字母、数字、下划线或短横线）、`display_name`（1–30 字符）、`password`（8–128 字符）和完整 `avatar`。可选填 `college` 和 `class_name`，每项去掉首尾空格后最长 40 个字符，空值保存为 null。注册后返回 201，建立学生会话并返回 `user` 和新 `csrf_token`。重复学号返回 409。当前本地系统不核验学籍。
- `POST /api/auth/avatar` 仅学生可用，提交 `{"avatar":{...}}` 修改自己的形象并返回 `user`。两个接口均要求 CSRF 令牌。
- 机甲的 `avatar` 支持 V4-001 至 V4-004，青鸾示例为 `{"model":"V4-003","wings":100,"parts":{"B08":["#40eaf7","metal"]}}`。`wings` 为 0–100 的整数，控制青鸾、赤凰的羽翼和渊鲸的推进器，白隼保留此字段。仅保存改动的零件，键名取自 `frontend/src/mecha/parts.json`，值为六位十六进制颜色和 factory、matte、gloss、metal 中的一种表面处理。空对象 `parts: {}` 表示出厂涂装。详见[机甲工坊](mecha.md)。
- 经典形象的 `avatar` 包含四项。表情 `expression` 可选 smile、cheer、shy，服装 `outfit` 可选 cape、hoodie、sailor，配色 `palette` 可选 violet、mint、peach、midnight，发饰 `charm` 可选 star、moon、flower。旧账号的空值使用默认形象。
- 申请保存学生主动选择的 `scene`。管理员查看学员时默认展示生效中的申请，其次展示标为待审批的预览，否则展示日常形象。历史记录保留当时选择的场景，外观使用学生当前配置。系统不根据文字推断病症。

## 管理员学员名册

管理员可在下一次请求中用 `If-None-Match` 回传上次响应的 `ETag`。通过身份校验后，若名册内容未变则返回 304，不带响应体。客户端仅在当前页面内复用上次成功读取的名册，响应设置 `Cache-Control: no-store`。

`GET /api/admin/students` 仅管理员可读，未登录返回 401，学生访问返回 403。成功时 `data.items` 按学员 ID 排列，含没有申请的学员。每项返回 `id`、`display_name`、`account`、`college`、`class_name`、`avatar`，以及下列申请编号。单个编号允许为空，多条符合时取编号最大的一条。

- `active_id` 表示已批准且当前位于请假时段的申请。按北京时间判断，含开始时间，不含结束时间。
- `pending_id` 表示待审批申请。待审批本身不算正在请假。
- `latest_id` 表示最近提交的申请。
- `pending_ids` 为这个学员所有待审批申请的编号数组，按编号从大到小排列，没有待审批申请时返回空数组。学员卡片的计数按人数统计，机库中的“下一份申请”按申请份数切换。

“未请假”仅表示当前没有生效的请假记录，不表示已确认到校。

## 写接口安全约定

1. 调用 `GET /api/auth/me`，从 `data.csrf_token` 取得随机会话令牌；会话 Cookie 仍为 HttpOnly，令牌不写入 `localStorage`。
2. 登录、退出、学生创建和管理员审批等 POST 请求必须携带 `X-CSRF-Token`。登录成功和退出会轮换令牌，前端使用最新响应值。
3. 缺失或错误令牌返回 HTTP `403`、`error.code=csrf_failed`，提示“安全校验失败，请刷新页面后重试。”。
4. 同一账号与 IP 在 15 分钟内连续失败达到 5 次后，登录返回 HTTP `429`、`error.code=login_rate_limited` 和 `Retry-After`；成功登录清空该键的失败计数。该限流适用于单 Waitress 进程，多进程部署需改用共享存储。

## 创建请假申请

- 方法：`POST /api/student/requests`
- 调用方：已登录且角色为 `student` 的页面，使用同源 HttpOnly 会话 Cookie。
- 请求头：`Content-Type: application/json`、`X-CSRF-Token: <从 /api/auth/me 获取的令牌>`
- 服务端从会话确定 `student_id`；客户端不能指定审批状态、审批人或审批时间。

### 请求字段

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| `scene` | string 或 null | 可选，感冒 cold、发烧 fever、肚子疼 stomach、旅行 travel、睡过头 overslept |
| `reason` | string | 必填，去除首尾空白后 5～500 个字符 |
| `start_at` | string | 必填，本地 ISO 8601 时间，晚于服务器当前时间 |
| `end_at` | string | 必填，本地 ISO 8601 时间，晚于 `start_at` |

请求示例：

```json
{
  "reason": "参加专业实践并按时返校。",
  "start_at": "2026-11-10T09:00",
  "end_at": "2026-11-10T18:00"
}
```

### 成功

HTTP `201 Created`。`data.request` 返回：`id`、`student_id`、`reason`、`scene`、`start_at`、`end_at`、`status`、`submit_at`、`reviewer_id`、`review_comment`、`reviewed_at`、`reviewer_name`、`created_at`、`updated_at`。

```json
{
  "ok": true,
  "data": {
    "request": {
      "id": 5,
      "student_id": 1,
      "reason": "参加专业实践并按时返校。",
      "start_at": "2026-11-10T09:00",
      "end_at": "2026-11-10T18:00",
      "status": "pending",
      "reviewer_id": null,
      "review_comment": null,
      "reviewed_at": null,
      "reviewer_name": null
    }
  }
}
```

示例省略了由服务器生成的三个审计时间字段；实际响应会完整返回。

### 失败

字段违规返回 HTTP `400 Bad Request`，错误码为 `validation_error`。例如事由只有一个字符：

```json
{
  "ok": false,
  "error": {
    "code": "validation_error",
    "message": "请检查提交的信息。",
    "fields": {
      "reason": "请假事由需为 5～500 个字符。"
    }
  }
}
```

页面在字段附近显示“事由需填写 5–500 个字符”。未登录返回 HTTP `401` 和“请先登录。”；学生以外身份返回 HTTP `403` 和“当前身份无权执行此操作。”
