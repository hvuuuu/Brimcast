"""Mở ứng dụng trong gói như người dùng, khi máy chưa cắm iPhone: app_check.py <thư mục gói>"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

root = Path(sys.argv[1])
env = {**os.environ, "BRIMCAST_NO_WINDOW": "1"}
app = subprocess.Popen([sys.executable, "-X", "utf8", str(root / "app/brimcast_control.py")], env=env, stdout=subprocess.PIPE, text=True)
try:
    url = app.stdout.readline().strip()
    base, token = url.split("/?t=")

    def call(path, method="GET", tok=token):
        req = urllib.request.Request(base + path, method=method, headers={"X-Token": tok})
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.load(r)

    assert "Thiết lập bằng cáp" in urllib.request.urlopen(url, timeout=10).read().decode()
    try:
        call("/state", tok="sai")
        raise SystemExit("FAIL: nhận mã sai")
    except urllib.error.HTTPError as e:
        assert e.code == 403
    for path in ("/setup", "/connect/wifi"):
        call(path, "POST")
        for _ in range(60):
            state = call("/state")
            if state["phase"] == "idle":
                break
            time.sleep(0.5)
        print(path, "->", state["error"])
        assert state["error"] and "Lỗi chưa rõ" not in state["error"], state
finally:
    app.kill()
print("app check passed")
