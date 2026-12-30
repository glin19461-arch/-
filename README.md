# 机甲请假系统

[免登录在线预览](https://leavenote-mecha.giddyshell512.chatgpt.site) · [下载机甲请假系统源码包](downloads/机甲请假系统-源码.zip)

在线预览仅使用当前标签页的示例数据。画面左眼进入学生端，右眼进入管理员端。

面向 Windows 电脑的学生请假与审批系统。通过实时 3D 机甲的双眼选择身份，学生可以提交请假申请、定制机体和查看审批进度，管理员可以在旋转的学员卡片中查看和处理申请。

## 下载 Windows 版

**[下载完整程序包（Windows x64，约 32 MB）](https://github.com/glin19461-arch/mecha-leave-system/releases/download/v1.0.0/LeaveNote-PC-Win64-20261227-090205.zip)** · [版本与校验文件](https://github.com/glin19461-arch/mecha-leave-system/releases/tag/v1.0.0)

也可从 [仓库下载目录](downloads/) 获取相同版本的程序包及校验文件。开发者可 [下载 main 分支源码](https://github.com/glin19461-arch/mecha-leave-system/archive/refs/heads/main.zip)。v1.0.0 标签保留最早的交付记录，完整代码在 main 分支。

[认证与权限](AUTHENTICATION.md) · [API 文档](docs/api.md) · [桌面交互](docs/desktop-interactions.md) · [机甲资源](docs/mecha.md)

1. 完整解压，保留 `LeaveNote.exe` 旁的 `_internal` 文件夹。
2. 双击 `LeaveNote.exe`，选择「免登录演示」，点击「启动并打开浏览器」。使用期间保持运行中心开启。
3. 点击画面左眼进入学生端，右眼进入管理员端。演示数据仅在同一标签页中共享。

推荐使用 Windows 10 或 11 的 64 位版本，以及开启硬件加速的 Edge 或 Chrome。无需安装 Python、Node.js 或 Blender。

## 使用与共享

- **学生端**　选择请假事由和时段，核对后提交。在「我的记录」里查看结果。
- **管理员端**　拖拽或滚动切换学员，右键翻面，左键打开工坊。空格可暂停或恢复自动巡游。
- **本机使用**　首次启动为管理员 `admin` 设置密码。学生从登录页注册。需要同时试用两个身份时，请使用不同浏览器或隐私窗口。
- **局域网共享**　只在一台主机上启动共享服务，其他电脑用浏览器访问主机提供的地址。当前共享模式使用明文 HTTP，仅用于可信内网和测试数据，请勿暴露到公网或录入真实隐私资料。

本版未做代码签名。可在下载目录中运行以下 PowerShell 命令，核对输出和同名 `.sha256` 文件。

```powershell
Get-FileHash .\LeaveNote-PC-Win64-20261227-090205.zip -Algorithm SHA256
```

详细的备份与更新步骤见包内「先读我.txt」。请勿将本机数据库、密钥、日志及备份随程序转发。

## 机体与许可

机体设计、网格和预览图来自 vv4k3r 的 [MECHAIDOLL](https://github.com/MapleWaker/MECHAIDOLL)，采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。本项目转换了模型格式，并调整材质、灯光、关节动作和交互。组件许可与详细改动见包内 `licenses` 目录。

## 从源码启动

Windows 开发环境使用 64 位 Python 3.12、Node.js 24 和 npm。解压源码后，在含有 frontend 和 backend 的目录打开 PowerShell。

```powershell
.\scripts\setup.ps1
Push-Location backend
.\.venv\Scripts\python.exe -m flask --app wsgi seed-demo
Pop-Location
.\scripts\start-dev.ps1
```

浏览器打开 http://127.0.0.1:5173/login 。开发预览使用当前标签页的示例数据。切换至账号登录后才能访问本机数据库。首次安装脚本生成私有的 .env，seed-demo 使用其中的两项演示密码创建 student_demo 和 admin，不会覆盖已有账号。开发数据库与桌面版分开保存。

- 结束开发服务可运行 `.\scripts\stop-dev.ps1`。
- 生成 Windows 包可运行 `.\scripts\build-windows.ps1`，产物位于 `artifacts/release`。
- 双眼入口和机甲渲染在 `frontend/src/sentinel`、`frontend/src/mecha`。登录和角色授权在 `backend/app/auth.py`，桌面启动器位于 `backend/desktop`。
- 账号只由本机数据库管理，未对接学校统一身份认证。请勿公开上传本地配置、数据库或会话密钥。
