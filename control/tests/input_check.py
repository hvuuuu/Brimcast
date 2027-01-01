"""Chạy trình xem thật trong Chromium với iPhone giả, kiểm tra lệnh chạm và phím gửi đi.

Cần: pip install pymobiledevice3 playwright
"""
import asyncio
import json
import os
import sys
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["BRIMCAST_NO_WINDOW"] = "1"
import logging

logging.disable(logging.CRITICAL)  # iPhone giả không có luồng hình
import brimcast_control as bc  # noqa: E402
from playwright.async_api import async_playwright  # noqa: E402


async def main() -> None:
    sent: list[tuple[str, dict]] = []
    port = bc.free_port()
    viewer = bc.viewer_class()(types.SimpleNamespace(service=types.SimpleNamespace(address=("::1", 0))), http_port=port, audio_default_on=False)

    async def record(path):
        async def handler(body):
            sent.append((path, json.loads(body)))
            return 200, b"ok"
        return handler

    viewer._uhs = viewer._indigo = object()
    viewer._handle_touch = await record("touch")
    viewer._handle_button = await record("button")
    viewer._handle_key = await record("key")
    worker = asyncio.create_task(viewer._hid_worker())
    http = await asyncio.start_server(viewer._handle_http, "127.0.0.1", port)

    def take():
        out = sent[:]
        sent.clear()
        return out

    def check(name, ok, got=""):
        print(("ok  " if ok else "FAIL"), name, "" if ok else got)
        if not ok:
            raise SystemExit(1)

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={"width": 560, "height": 1000})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(f"http://127.0.0.1:{port}/")
        await page.evaluate("canvas.width=1320;canvas.height=2868;ctx.fillStyle='#357';ctx.fillRect(0,0,1320,2868);fitCanvasToViewport()")
        await asyncio.sleep(0.4)
        box = await page.locator("#c").bounding_box()
        px = lambda fx, fy: (box["x"] + fx * box["width"], box["y"] + fy * box["height"])
        near = lambda v, f: abs(v / 65535 - f) < 0.01

        await page.mouse.click(*px(0.25, 0.75))
        await asyncio.sleep(0.3)
        got = take()
        check("bấm", [g[1]["type"] for g in got] == ["contact", "release"] and near(got[0][1]["x"], 0.25) and near(got[0][1]["y"], 0.75), got)

        await page.mouse.move(*px(0.5, 0.8))
        await page.mouse.down()
        await page.mouse.move(*px(0.5, 0.2), steps=30)
        await page.mouse.up()
        await asyncio.sleep(0.5)
        got = [g[1] for g in take()]
        ys = [g["y"] for g in got]
        check("vuốt đúng thứ tự", near(ys[0], 0.8) and near(ys[-1], 0.2) and ys == sorted(ys, reverse=True) and got[-1]["type"] == "release", got)

        await page.mouse.move(*px(0.5, 0.5))
        for _ in range(12):
            await page.mouse.wheel(0, 100)
        await asyncio.sleep(0.6)
        got = [g[1] for g in take()]
        check("lăn chuột xuống thì kéo lên", got[0]["y"] > got[1]["y"] and got[-1]["type"] == "release", got)
        state = False
        for g in got:
            check_ok = state or g["type"] == "contact"
            if not check_ok:
                check("lăn chuột không nhấc tay hai lần", False, got)
            state = g["type"] == "contact"
        check("lăn chuột nhấc tay khi dừng", not state)

        await page.mouse.click(*px(0.5, 0.5), button="right")
        await asyncio.sleep(0.2)
        got = take()
        check("chuột phải = Home, một lần", got == [("button", {"name": "home", "state": "press"})], got)

        await page.keyboard.press("Shift+Slash")
        await asyncio.sleep(0.2)
        got = take()
        check("gõ được dấu ?", any(0x38 in g[1]["usages"] and 0xE1 in g[1]["usages"] for g in got) and got[-1][1]["usages"] == [], got)

        await page.keyboard.press("Control+KeyC")
        await asyncio.sleep(0.2)
        got = take()
        check("Ctrl+C thành Cmd+C", any(set(g[1]["usages"]) == {0xE3, 0x06} for g in got), got)

        for name, first, last in (("Quay lại", (0.002, 0.5), (0.7, 0.5)), ("Đa nhiệm", (0.5, 0.998), (0.5, 0.55))):
            await page.get_by_role("button", name=name).click()
            await asyncio.sleep(1.3)
            got = [g[1] for g in take()]
            check(name, near(got[0]["x"], first[0]) and near(got[0]["y"], first[1]) and near(got[-1]["x"], last[0]) and near(got[-1]["y"], last[1]), got)

        # iPhone xoay ngang: khung hình đổi chiều, toạ độ gửi đi phải quay lại theo thân máy
        await page.evaluate("visualRotation=90;canvas.width=2868;canvas.height=1320;fitCanvasToViewport()")
        await asyncio.sleep(0.3)
        box = await page.locator("#c").bounding_box()
        await page.mouse.click(*px(0.1, 0.2))
        await asyncio.sleep(0.3)
        got = [g[1] for g in take()]
        check("bấm đúng chỗ khi xoay ngang", near(got[0]["x"], 0.2) and near(got[0]["y"], 0.9), got)

        check("không có lỗi trang", not errors, errors)
        if len(sys.argv) > 1:
            await page.evaluate("visualRotation=0;canvas.width=1320;canvas.height=2868;ctx.fillStyle='#357';ctx.fillRect(0,0,1320,2868);fitCanvasToViewport()")
            await page.screenshot(path=sys.argv[1])
        await browser.close()

    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    writer.write(b"GET / HTTP/1.1\r\nHost: evil.example\r\n\r\n")
    check("chặn tên miền lạ", b"403" in await reader.readline())
    worker.cancel()
    http.close()
    print("input check passed")
    os._exit(0)


asyncio.run(main())
