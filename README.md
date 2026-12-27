# 假条 · LeaveNote

面向 Windows 电脑的学生请假与审批系统。通过实时 3D 机甲的双眼选择身份，学生可以提交请假申请、定制机体和查看审批进度，管理员可以在旋转的学员卡片中查看和处理申请。

## 下载 Windows 版

**[下载完整程序包（Windows x64，约 32 MB）](https://github.com/glin19461-arch/-/releases/download/v1.0.0/LeaveNote-PC-Win64-20261227-090205.zip)** · [版本与校验文件](https://github.com/glin19461-arch/-/releases/tag/v1.0.0)

请使用上面的程序包。GitHub 自动生成的 Source code 压缩包只包含发布说明与校验文件。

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
