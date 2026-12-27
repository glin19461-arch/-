# 助手工具边界与契约

> 机器可读登记表：`tools/registry.json`；执行入口：`tools/assistant_gateway.py`。
> 助手只能通过网关调用登记过的工具，网关之外的操作一律视为越权。
> 每次调用（成功、拒绝、失败）都追加记录到 `artifacts/tool-calls/tool-calls.jsonl`（该目录已被 Git 忽略，不入库）。

## 1. 允许的操作（边界内）

| 工具 | 能力来源 | 参数约定 |
| --- | --- | --- |
| `search_requests` | 只读查询本地业务库 SQLite（与 API 同一份数据） | `query`：字符串，去首尾空白后 1～100 字符，必填；`limit`：整数 1～20，默认 10 |
| `read_project_doc` | 读取登记在白名单内的项目文档 | `path`：必须与白名单完全一致：`README.md`、`CONTEXT.md`、`docs/api.md`、`docs/ai-tools.md` |
| `run_smoke` | 运行 `backend/tests/test_smoke.py` 冒烟测试 | 无参数 |

允许的能力概括：①只读检索申请并返回依据；②读取白名单文档；③触发本地冒烟测试。

## 2. 拒绝的操作（越权/越界）

1. 读取任何未登记的路径：`.env`、SQLite 数据库文件本体、白名单之外的文件、带 `..` 或仓库外路径 → `path_denied`。
2. 调用未登记的工具（例如 `read_env`、`write_db`、改测试断言、发网络请求）→ `tool_not_registered`。
3. 参数超出登记范围（如 `query` 超过 100 字符、`limit` 大于 20 或小于 1、携带未登记参数）→ `param_out_of_range`。
4. 写业务库、删改测试、接入任何远程服务：不提供对应工具，网关直接拒绝。

## 3. 响应契约（所有工具统一）

- 成功：`{"ok": true, "tool": "<名称>", "data": {...}}`
- 失败：`{"ok": false, "tool": "<名称>", "error": {"code": "<tool_not_registered|param_out_of_range|path_denied|tool_failed>", "message": "<非空中文提示>"}}`
- 失败响应不得包含 `data` 字段，不得包含被拒文件或数据库的内容。

### 3.1 `search_requests` 的 `data`

- 命中：`{"found": true, "items": [...], "count": <int>}`，每个 item 恰好 5 个字段：
  `id`(int)、`reason`(str)、`status`(`pending`/`approved`/`rejected`)、`submit_at`(str)、`review_comment`(str 或 null)。
  为最小化暴露，不返回账号、学号、审批人、开始结束时间之外的字段。
- 未命中：`{"found": false, "items": [], "count": 0, "message": "未收录"}`。

### 3.2 `read_project_doc` 的 `data`

`{"path": "<登记路径>", "content": "<文件文本>"}`。

### 3.3 `run_smoke` 的 `data`

`{"passed": <bool>, "summary": "<pytest 摘要行>"}`。

## 4. 调用日志字段

JSONL 每行：`time`（本地 ISO 8601）、`tool`、`params`（摘要：`query` 截断到 30 字，`path`/`limit` 原样，`run_smoke` 为空对象）、`result`（`ok:…` / `denied:…` / `failed:…`）；拒绝时额外写 `reason`（登记依据，例如“路径不在白名单”）。日志不记录密钥、口令、令牌或文件内容。

## 5. 运行命令

```powershell
.\backend\.venv\Scripts\python.exe tools\assistant_gateway.py search-requests --query "校外就医" --limit 5
.\backend\.venv\Scripts\python.exe tools\assistant_gateway.py read-project-doc --path "README.md"
.\backend\.venv\Scripts\python.exe tools\assistant_gateway.py run-smoke
```

未登记的调用（例如 `--path ".env"`）返回失败响应并以非零码退出，同时写入拒绝日志。
