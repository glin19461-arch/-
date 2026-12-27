"""Native controls for the two isolated Windows builds."""
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sys
import tkinter as tk
from tkinter import messagebox, ttk
import webbrowser

from desktop.server import (
    LOOPBACK, DATA_FILE, DesktopServer, admin_ready, backup_database, create_owner,
    data_home, lan_addresses, office_app, showcase_app,
)


def resources():
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parents[2] / ".run" / "desktop-ui"


NAVY, PANEL, WHITE = "#080f19", "#102334", "#ecf5ff"
GREY, MINT, ORANGE = "#a4b7c8", "#7bf1df", "#faba77"


def panel(parent, color=NAVY):
    return tk.Frame(parent, bg=color)


def text(parent, label, size=10, color=GREY, bold=False, **kw):
    return tk.Label(
        parent, text=label, font=("Microsoft YaHei UI", size, "bold" if bold else "normal"),
        bg=parent.cget("bg"), fg=color, justify="left", bd=0, anchor="w", **kw,
    )


def button(parent, label, call, primary=False):
    return tk.Button(
        parent, text=label, font=("Microsoft YaHei UI", 10, "bold" if primary else "normal"),
        command=call, bg=MINT if primary else "#1a3448", fg=NAVY if primary else WHITE,
        activebackground=WHITE if primary else "#26546a", activeforeground=NAVY if primary else WHITE,
        padx=16, pady=8, bd=0, relief="flat", cursor="hand2", highlightthickness=1,
        disabledforeground="#7894aa",
    )


class Launcher:
    def __init__(self, root, home, assets, open_page=webbrowser.open):
        self.root = root
        self.home = home
        self.assets = assets
        self.browse = open_page
        self.server = None
        self.mode = "demo"
        self.adapter = tk.StringVar(root)
        self.port = tk.StringVar(root, value="8180")
        self.passcode = tk.StringVar(root)
        self.confirm = tk.StringVar(root)
        self.status = tk.StringVar(root)
        self.address = tk.StringVar(root)
        self.window()
        self.root.after(700, self.monitor)

    def window(self):
        self.root.title("假条  ·  运行中心")
        self.root.configure(bg=NAVY)
        self.root.resizable(False, False)
        self.root.protocol("WM_DELETE_WINDOW", self.exit)
        icon = self.assets / "leave.ico"
        if icon.exists() and os.name == "nt":
            self.root.iconbitmap(str(icon))
        page = panel(self.root)
        page.pack(padx=30, pady=24)
        page.columnconfigure(0, weight=1)
        top = panel(page)
        top.grid(row=0, column=0, sticky="ew")
        text(top, "假条", 23, WHITE, True).pack(side="left")
        text(top, " /  LEAVE NOTE", 10, MINT, True).pack(side="left", padx=14)
        self.live = text(top, "●   未启动", 10)
        self.live.pack(side="right")
        text(page, "请选择运行方式。使用期间请保持此窗口开启。").grid(
            row=1, column=0, sticky="w", pady=(8, 18))
        modes = panel(page)
        modes.grid(row=2, column=0, sticky="ew")
        self.mode_buttons = {}
        for i, (key, title) in enumerate((("demo", "免登录演示"), ("local", "本机使用"), ("lan", "局域网共享"))):
            btn = button(modes, title, lambda k=key: self.select(k))
            modes.columnconfigure(i, weight=1, uniform="mode")
            btn.grid(row=0, column=i, padx=(0 if not i else 6, 0), sticky="ew")
            self.mode_buttons[key] = btn
        self.content = panel(page, PANEL)
        self.content.grid(row=3, column=0, sticky="ew", pady=(12, 12))
        self.message = text(page, "", 10, ORANGE, textvariable=self.status, wraplength=490)
        self.message.grid(row=4, column=0, sticky="ew", pady=(0, 9))
        controls = panel(page)
        controls.grid(row=5, column=0, sticky="ew")
        self.primary = button(controls, "启动并打开浏览器", self.start, True)
        self.primary.pack(side="left", fill="x", expand=True)
        self.stop_button = button(controls, "停止服务", self.stop)
        self.stop_button.pack(side="left", padx=(8, 0))
        self.stop_button.configure(state="disabled")
        bottom = panel(page)
        bottom.grid(row=6, column=0, sticky="ew", pady=(18, 0))
        button(bottom, "打开数据目录", lambda: os.startfile(str(self.home))).pack(side="left")
        self.backup_button = button(bottom, "备份数据", self.backup)
        self.backup_button.pack(side="left", padx=(8, 0))
        text(bottom, "PC   /   1.0", 9, GREY).pack(side="right")
        self.select("demo")
        self.root.bind("<Return>", lambda event: self.primary.invoke())

    def clear(self):
        self.passcode.set("")
        self.confirm.set("")
        self.status.set("")
        self.message.configure(fg=ORANGE)
        for item in self.content.winfo_children():
            item.destroy()
        frame = panel(self.content, PANEL)
        frame.pack(padx=22, pady=21, fill="both", expand=True)
        frame.columnconfigure(0, weight=1, minsize=450)
        return frame

    def select(self, mode):
        if self.server:
            return
        self.mode = mode
        body = self.clear()
        for key, btn in self.mode_buttons.items():
            btn.configure(bg="#16433f" if key == mode else "#152638",
                          fg=MINT if key == mode else GREY, state="normal")
        self.primary.configure(state="normal")
        self.backup_button.configure(state="normal" if (self.home / DATA_FILE).is_file() else "disabled")
        self.needs_owner = False
        if mode == "demo":
            text(body, "双眼入口体验", 14, WHITE, True).grid(sticky="w")
            text(body, "左眼进入学生机库，右眼进入管理员工作区。").grid(sticky="w", pady=(10, 5))
            text(body, "示例申请只保留在当前标签页，不会读写正式数据。").grid(sticky="w")
            text(body, "想保存申请，请切换到本机使用或局域网共享。", 10, MINT).grid(sticky="w", pady=(18, 2))
            return
        try:
            app = office_app(self.home, self.assets / "office", [LOOPBACK])
            self.needs_owner = not admin_ready(app)
        except Exception as exc:
            self.failure(exc)
            self.primary.configure(state="disabled")
            return
        if self.needs_owner:
            text(body, "首次使用  ·  管理员账号 admin", 13, WHITE, True).grid(sticky="w")
            text(body, "设置 10–128 位密码并妥善保管。学生从登录页自行注册。").grid(sticky="w", pady=(7, 10))
            for label, variable in (("设置密码", self.passcode), ("再次输入", self.confirm)):
                row = panel(body, PANEL)
                row.grid(sticky="ew", pady=4)
                text(row, label).pack(side="left", padx=(0, 15))
                entry = tk.Entry(row, textvariable=variable, show="*", bg=NAVY, fg=WHITE,
                                 insertbackground=WHITE, relief="flat", font=("Segoe UI", 12))
                entry.pack(side="left", fill="x", expand=True, ipady=5)
        else:
            text(body, "管理员账号  ·  admin", 14, WHITE, True).grid(sticky="w")
            text(body, "左眼登录学生账号，右眼登录管理员账号。").grid(sticky="w", pady=(9, 6))
        if mode == "lan":
            self.network_picker(body)
        else:
            text(body, "仅这台电脑可访问。与局域网模式共用本机数据库。", 10, MINT).grid(sticky="w", pady=(14, 0))

    def network_picker(self, body):
        addresses = lan_addresses()
        if self.adapter.get() not in addresses:
            self.adapter.set(addresses[0] if addresses else "")
        row = panel(body, PANEL)
        row.grid(sticky="ew", pady=(15, 5))
        text(row, "共享网卡").pack(side="left", padx=(0, 9))
        ttk.Combobox(row, values=addresses, textvariable=self.adapter, state="readonly", width=19).pack(side="left")
        text(row, "端口").pack(side="left", padx=(16, 8))
        tk.Entry(row, textvariable=self.port, bg=NAVY, fg=WHITE, width=6,
                 insertbackground=WHITE, relief="flat", font=("Segoe UI", 11)).pack(side="left")
        text(body, "仅在受信任的内网试用。HTTP 不加密，请勿传输真实隐私资料。", 9, ORANGE).grid(sticky="w", pady=(8, 0))
        if not addresses:
            self.status.set("没有可用的内网 IPv4。连接网络后重新选择局域网共享。")
            self.primary.configure(state="disabled")

    def open_office(self):
        lan = self.adapter.get() if self.mode == "lan" else None
        port = 0
        if self.mode == "lan":
            if not lan or lan not in lan_addresses():
                raise ValueError("网络地址已变更，请重新选择共享网卡。")
            raw = self.port.get()
            if not raw.isascii() or not raw.isdigit() or len(raw)>5 or not 1024 <= int(raw) <= 65535:
                raise ValueError("端口需为 1024–65535 之间的整数。")
            port = int(raw)
        app = office_app(self.home, self.assets / "office", [LOOPBACK, lan] if lan else [LOOPBACK])
        if self.needs_owner:
            if self.passcode.get() != self.confirm.get():
                raise ValueError("两次输入的密码不一致。")
            create_owner(app, self.passcode.get())
            self.select(self.mode)
        return DesktopServer(app, lan, port)

    def start(self):
        if self.server:
            self.browse(self.server.home)
            return
        try:
            if self.mode == "demo":
                app = showcase_app(self.assets / "demo", self.assets / "office")
                service = DesktopServer(app)
            else:
                service = self.open_office()
        except Exception as exc:
            self.failure(exc)
            return
        self.server = service
        body = self.clear()
        self.live.configure(text="●   服务运行中", fg=MINT)
        for btn in self.mode_buttons.values():
            btn.configure(state="disabled")
        self.stop_button.configure(state="normal")
        self.primary.configure(text="打开浏览器")
        text(body, "发给同一内网的使用者" if service.shared else "在本机浏览器打开", 13, WHITE, True).grid(sticky="w")
        self.address.set(service.shared or service.home)
        row = panel(body, PANEL)
        row.grid(sticky="ew", pady=12)
        tk.Entry(row, textvariable=self.address, readonlybackground=NAVY, fg=MINT,
                 font=("Consolas", 12), bd=0, state="readonly").pack(side="left", ipady=9, fill="x", expand=True)
        button(row, "复制地址", self.copy).pack(side="left", padx=(8, 0))
        msg = "学生打开此地址后自行注册。关掉启动器会停止共享。" if service.shared else (
            "使用示例数据。请在同一标签页切换学生和管理员。" if self.mode == "demo" else "可以在不同的浏览器或隐私窗口分别登录两种身份。")
        text(body, msg).grid(sticky="w")
        if not self.browse(service.home):
            self.status.set("请复制地址，在 Edge 或 Chrome 中打开。")

    def monitor(self):
        if self.server and self.server.stopped.is_set():
            self.stop()
            self.status.set("服务异常停止，请重新启动并查看数据目录中的日志。")
        self.root.after(750, self.monitor)

    def stop(self):
        if not self.server:
            return
        self.server.close()
        self.server = None
        self.live.configure(text="●   未启动", fg=GREY)
        self.primary.configure(text="启动并打开浏览器")
        self.stop_button.configure(state="disabled")
        self.select(self.mode)

    def copy(self):
        self.root.clipboard_clear()
        self.root.clipboard_append(self.address.get())
        self.message.configure(fg=MINT)
        self.status.set("地址已复制。")

    def backup(self):
        try:
            dest = backup_database(self.home)
        except Exception as exc:
            self.failure(exc)
            return
        self.message.configure(fg=MINT)
        self.status.set("备份完成，见数据目录下的 backups 目录。")
        os.startfile(str(dest.parent))

    def failure(self, exc):
        self.message.configure(fg=ORANGE)
        if isinstance(exc, (RuntimeError, ValueError, FileNotFoundError)):
            self.status.set(str(exc))
        elif isinstance(exc, OSError) and getattr(exc, "winerror", 0) in (10013, 10048):
            self.status.set("端口被占用或不可用，换一个端口再试。")
        else:
            logging.exception("Launch error")
            self.status.set("操作失败，请检查数据目录中的 launcher.log。")

    def exit(self):
        if self.server:
            self.server.close()
        self.root.destroy()


def check_installation():
    """Exercise the frozen application with isolated data and no visible window."""
    import json
    import re
    import secrets
    from tempfile import TemporaryDirectory
    from urllib.request import build_opener, ProxyHandler

    http = build_opener(ProxyHandler({}))
    with TemporaryDirectory(prefix="LeaveNoteCheck-") as temporary:
        root = tk.Tk()
        root.withdraw()
        launcher = Launcher(root, Path(temporary), resources(), lambda url: True)
        try:
            for mode in ("demo", "local", "local"):
                launcher.select(mode)
                if launcher.needs_owner:
                    token = secrets.token_urlsafe(24)
                    launcher.passcode.set(token)
                    launcher.confirm.set(token)
                launcher.start()
                root.update()
                if not launcher.server:
                    raise RuntimeError(launcher.status.get())
                base = launcher.server.home
                with http.open(base + "login", timeout=5) as response:
                    html = response.read().decode("utf-8")
                script = re.search(r'src="(/assets/[^"]+\.js)"', html)
                if not script:
                    raise RuntimeError("The frontend entry is missing.")
                for relative in (script[1].lstrip("/"), "mecha/V4-003.glb", "favicon.svg"):
                    with http.open(base + relative, timeout=5) as response:
                        if not response.read(24):
                            raise RuntimeError("A bundled asset is empty.")
                with http.open(base + "api/auth/me", timeout=5) as response:
                    info = json.load(response)["data"]
                    if ("csrf_token" in info) != (mode == "local"):
                        raise RuntimeError("Unexpected service mode.")
                launcher.stop()
                if mode == "local" and launcher.needs_owner:
                    raise RuntimeError("Owner was lost.")
            backup_database(Path(temporary))
        finally:
            launcher.exit()


def main():
    if sys.argv[1:] == ["--self-test"]:
        try:
            check_installation()
        except Exception:
            import traceback
            import tempfile
            (Path(tempfile.gettempdir()) / "LeaveNote-diagnostic.log").write_text(
                traceback.format_exc(), encoding="utf-8")
            raise SystemExit(1)
        return
    root = tk.Tk()
    root.withdraw()
    try:
        home = data_home()
        home.mkdir(parents=True, exist_ok=True)
        logging.basicConfig(level=logging.WARNING, handlers=[
            RotatingFileHandler(home / "launcher.log", maxBytes=300000, backupCount=2, encoding="utf-8")
        ])
        root.report_callback_exception = lambda kind, err, tb: logging.error("Window error", exc_info=(kind, err, tb))
        Launcher(root, home, resources())
        root.deiconify()
        root.mainloop()
    except Exception as exc:
        messagebox.showerror("假条", "启动失败，请检查解压目录和写入权限。\n" + str(exc), parent=root)
        raise


if __name__ == "__main__":
    main()
