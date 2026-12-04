#!/usr/bin/env python3
import fcntl
import subprocess
import sys
import threading
import urllib.request
from PyQt6.QtCore import QPointF, QTimer, Qt
from PyQt6.QtGui import QAction, QColor, QIcon, QPainter, QPen, QPixmap, QPolygonF
from PyQt6.QtWidgets import QApplication, QMenu, QSystemTrayIcon

TOGGLE_BIN = "/home/knight/llm/qwen-toggle"
LOCK_PATH = "/tmp/qwen-tray.lock"


def make_bolt_icon(state: str) -> QIcon:
    size = 64
    pix = QPixmap(size, size)
    pix.fill(Qt.GlobalColor.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.RenderHint.Antialiasing)

    bolt = QPolygonF([
        QPointF(35, 6),
        QPointF(12, 36),
        QPointF(30, 36),
        QPointF(26, 58),
        QPointF(52, 26),
        QPointF(33, 26),
    ])

    if state == "ready":
        p.setPen(QPen(QColor("#34D399"), 2.5))
        p.setBrush(QColor("#10B981"))
    elif state == "loading":
        p.setPen(QPen(QColor("#FBBF24"), 2.5))
        p.setBrush(QColor("#F59E0B"))
    else:
        p.setPen(QPen(QColor("#94A3B8"), 2.5))
        p.setBrush(QColor("#334155"))

    p.drawPolygon(bolt)
    p.end()
    return QIcon(pix)


def get_state() -> str:
    try:
        with urllib.request.urlopen("http://127.0.0.1:8081/v1/models", timeout=1.0) as r:
            if r.status == 200:
                return "ready"
    except Exception:
        pass
    res = subprocess.run(
        ["systemctl", "--user", "is-active", "--quiet", "qwen-llm.service"],
        check=False,
    )
    return "loading" if res.returncode == 0 else "off"


def get_vram_text() -> str:
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=memory.used,memory.total", "--format=csv,noheader,nounits"],
            text=True,
            timeout=1.5,
        ).strip()
        used, total = [x.strip() for x in out.split(",")]
        return f"VRAM: {used} / {total} MiB"
    except Exception:
        return "VRAM: N/A"


def run_async(*args: str) -> None:
    threading.Thread(
        target=lambda: subprocess.run([TOGGLE_BIN, *args], check=False),
        daemon=True,
    ).start()


def main() -> int:
    lock_file = open(LOCK_PATH, "w")
    try:
        fcntl.flock(lock_file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return 0

    app = QApplication(sys.argv)
    app.setQuitOnLastWindowClosed(False)

    icons = {
        "ready": make_bolt_icon("ready"),
        "loading": make_bolt_icon("loading"),
        "off": make_bolt_icon("off"),
    }

    tray = QSystemTrayIcon()
    menu = QMenu()

    status_action = QAction("Qwen 3.5 9B: checking...")
    status_action.setEnabled(False)
    menu.addAction(status_action)

    vram_action = QAction("VRAM: ...")
    vram_action.setEnabled(False)
    menu.addAction(vram_action)

    menu.addSeparator()

    chrome_toggle_action = QAction("Start + Open Chrome")
    chrome_toggle_action.triggered.connect(lambda: run_async("toggle"))
    menu.addAction(chrome_toggle_action)

    server_only_action = QAction("Start Server (Background)")
    server_only_action.triggered.connect(lambda: run_async("on", "--no-browser"))
    menu.addAction(server_only_action)

    open_chrome_action = QAction("Open Web UI in Chrome")
    open_chrome_action.triggered.connect(lambda: run_async("open"))
    menu.addAction(open_chrome_action)

    stop_server_action = QAction("Stop Server (Free VRAM)")
    stop_server_action.triggered.connect(lambda: run_async("off"))
    menu.addAction(stop_server_action)

    restart_action = QAction("Restart Server")
    restart_action.triggered.connect(
        lambda: threading.Thread(
            target=lambda: subprocess.run(["systemctl", "--user", "restart", "qwen-llm.service"], check=False),
            daemon=True,
        ).start()
    )
    menu.addAction(restart_action)

    menu.addSeparator()
    quit_action = QAction("Quit Tray")
    quit_action.triggered.connect(app.quit)
    menu.addAction(quit_action)

    tray.setContextMenu(menu)
    menu.aboutToShow.connect(lambda: vram_action.setText(get_vram_text()))

    def on_activated(reason):
        if reason == QSystemTrayIcon.ActivationReason.Trigger:
            run_async("toggle")

    tray.activated.connect(on_activated)

    last_state = None

    def refresh():
        nonlocal last_state
        state = get_state()
        if state != last_state:
            last_state = state
            tray.setIcon(icons[state])
            if state == "ready":
                tray.setToolTip("Local AI (Qwen 3.5 9B): ON — Click to stop")
                status_action.setText("Qwen 3.5 9B: ON")
                chrome_toggle_action.setVisible(False)
                server_only_action.setVisible(False)
                open_chrome_action.setVisible(True)
                stop_server_action.setVisible(True)
                micro_action.setVisible(True)
                restart_action.setVisible(True)
            elif state == "loading":
                tray.setToolTip("Local AI (Qwen 3.5 9B): Loading...")
                status_action.setText("Qwen 3.5 9B: Loading...")
                chrome_toggle_action.setVisible(False)
                server_only_action.setVisible(False)
                open_chrome_action.setVisible(False)
                stop_server_action.setVisible(True)
                micro_action.setVisible(False)
                restart_action.setVisible(False)
            else:
                tray.setToolTip("Local AI (Qwen 3.5 9B): OFF — Click to start + Chrome")
                status_action.setText("Qwen 3.5 9B: OFF")
                chrome_toggle_action.setVisible(True)
                server_only_action.setVisible(True)
                open_chrome_action.setVisible(False)
                stop_server_action.setVisible(False)
                micro_action.setVisible(False)
                restart_action.setVisible(False)

    refresh()
    tray.show()

    timer = QTimer()
    timer.timeout.connect(refresh)
    timer.start(2500)

    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
