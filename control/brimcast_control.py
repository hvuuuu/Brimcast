"""Bản thử Brimcast Điều khiển: xem và thao tác iPhone từ PC, không cần Bluetooth.

Dùng cổng dành cho lập trình viên của iOS (iOS 27 trở lên) qua pymobiledevice3.
Lần đầu cần cáp để ghép nối, các lần sau đi qua wifi.
"""
import asyncio
import contextlib
import json
import logging
import logging.handlers
import os
import secrets
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "BrimcastControl"
SAVED = DATA / "iphone.json"
LOG = DATA / "log.txt"
IDLE_QUIT = 180  # giây không còn cửa sổ nào hỏi trạng thái thì tự thoát

log = logging.getLogger("brimcast")


class Problem(Exception):
    """Lỗi kèm lời hướng dẫn cho người dùng."""


def explain(exc: BaseException) -> str:
    """Đổi lỗi kỹ thuật thành việc cần làm."""
    if isinstance(exc, Problem):
        return str(exc)
    from pymobiledevice3 import exceptions as e
    from pymobiledevice3.remote.core_device.display_service import is_media_in_use_error

    if is_media_in_use_error(exc) or "camera or microphone is in use" in str(exc):
        return "iPhone đang mở app dùng camera hoặc micro. Tắt app đó rồi thử lại."
    table = (
        (e.ConnectionFailedToUsbmuxdError, "Máy chưa có phần mềm kết nối của Apple. Cài Apple Devices từ Microsoft Store, mở lên một lần rồi thử lại."),
        (e.UserDeniedPairingError, "Bạn đã bấm Không tin cậy. Rút cáp, cắm lại rồi bấm Tin cậy trên iPhone."),
        (e.PasswordRequiredError, "Mở khoá iPhone rồi thử lại."),
        (e.PairingError, "Mở khoá iPhone, bấm Tin cậy và nhập mật mã, rồi thử lại."),
        (e.NoDeviceConnectedError, "Chưa thấy iPhone. Cắm cáp và mở khoá iPhone."),
        (e.DeviceVersionNotSupportedError, "Cần iOS 27 trở lên."),
        (e.DeviceNotFoundError, "Không thấy iPhone trên wifi. Mở khoá iPhone, để cùng wifi với PC, tắt VPN rồi thử lại."),
        (e.UserspaceTunnelUnavailableError, "Chưa ghép wifi. Cắm cáp và bấm Thiết lập bằng cáp trước."),
        ((asyncio.TimeoutError, TimeoutError), "iPhone không trả lời kịp. Mở khoá iPhone rồi thử lại."),
    )
    for kind, text in table:
        if isinstance(exc, kind):
            return text
    return f"Lỗi chưa rõ: {type(exc).__name__}: {exc}"


def load_saved() -> dict:
    with contextlib.suppress(OSError, ValueError):
        value = json.loads(SAVED.read_text(encoding="utf-8"))
        if isinstance(value, dict) and value.get("udid"):
            return value
    return {}


class Controller:
    def __init__(self) -> None:
        self.task: asyncio.Task | None = None
        self.server = None
        self.saved = load_saved()
        self.phase = "idle"  # idle | setup | connecting | live
        self.message = ""
        self.error = ""
        self.viewer_url = ""
        self.seen = time.monotonic()
        self.fps = self.fps_peak = 0

    def state(self) -> dict:
        return {
            "phase": self.phase,
            "message": self.message,
            "error": self.error,
            "phone": self.saved.get("name", ""),
            "wifiReady": bool(self.saved.get("udid")),
            "viewer": self.viewer_url,
            "fps": self.fps,
            "fpsPeak": self.fps_peak,
            "log": str(LOG),
        }

    def say(self, text: str) -> None:
        log.info("%s", text)
        self.message = text

    def start(self, phase: str, job) -> bool:
        if self.task and not self.task.done():
            return False
        self.phase, self.error, self.message = phase, "", ""
        self.task = asyncio.create_task(self._run(job))
        return True

    async def _run(self, job) -> None:
        try:
            await job()
        except asyncio.CancelledError:
            self.message = "Đã ngắt."
        except Exception as exc:
            log.exception("job failed")
            self.error, self.message = explain(exc), ""
        finally:
            self.phase, self.viewer_url, self.server = "idle", "", None

    async def stop(self) -> None:
        if self.task and not self.task.done():
            self.task.cancel()
            await asyncio.wait({self.task}, timeout=25)

    # ----- bước 1: cáp -----------------------------------------------------
    async def setup(self) -> None:
        from pymobiledevice3.exceptions import AlreadyMountedError, RemotePairingCompletedError
        from pymobiledevice3.lockdown import create_using_usbmux
        from pymobiledevice3.remote.tunnel_service import RemotePairingLockdownService
        from pymobiledevice3.remote.userspace_tunnel import UserspaceRsdTunnel
        from pymobiledevice3.services.amfi import AmfiService
        from pymobiledevice3.services.mobile_image_mounter import auto_mount
        from pymobiledevice3.usbmux import list_devices

        self.say("Đang tìm iPhone qua cáp…")
        async with asyncio.timeout(15):
            phones = [d for d in await list_devices() if d.is_usb]
        if not phones:
            raise Problem("Chưa thấy iPhone. Cắm cáp và mở khoá iPhone. Nếu vẫn không thấy, cài Apple Devices từ Microsoft Store.")
        if len(phones) > 1:
            raise Problem("Đang cắm nhiều thiết bị Apple. Chỉ để lại một chiếc iPhone.")

        self.say("Mở khoá iPhone, bấm Tin cậy nếu được hỏi…")
        phone = await create_using_usbmux(serial=phones[0].serial, connection_type="USB", autopair=True, pair_timeout=60)
        async with phone:
            name = phone.all_values.get("DeviceName", "iPhone")
            log.info("iOS %s, %s", phone.product_version, phone.product_type)
            if int(phone.product_version.split(".")[0]) < 27:
                raise Problem(f"iPhone đang chạy iOS {phone.product_version}, cần iOS 27 trở lên.")

            if not await phone.get_developer_mode_status():
                with contextlib.suppress(Exception):
                    await AmfiService(phone).reveal_developer_mode_option_in_ui()
                raise Problem(
                    "Cần bật Developer Mode. Trên iPhone mở Cài đặt > Quyền riêng tư & Bảo mật > Chế độ nhà phát triển, "
                    "bật lên, để máy khởi động lại và xác nhận. Xong bấm lại nút này."
                )

            self.say("Đang chuẩn bị công cụ trên iPhone. Lần đầu phải tải về, có thể mất vài phút…")
            async with UserspaceRsdTunnel(serial=phone.udid) as rsd:
                with contextlib.suppress(AlreadyMountedError):
                    await auto_mount(rsd)

            self.say("Đang ghép nối wifi…")
            with contextlib.suppress(Exception):
                await phone.set_enable_wifi_connections(True)
            service = await RemotePairingLockdownService.create(phone)
            try:
                with contextlib.suppress(RemotePairingCompletedError):
                    await service.connect(autopair=True)
            finally:
                await service.close()

            self.saved = {"udid": phone.udid, "name": name}
            SAVED.write_text(json.dumps(self.saved, ensure_ascii=False), encoding="utf-8")
        self.say("Xong. Rút cáp rồi bấm Kết nối qua wifi.")

    # ----- bước 2: điều khiển ----------------------------------------------
    async def connect(self, usb: bool) -> None:
        from pymobiledevice3.exceptions import AlreadyMountedError
        from pymobiledevice3.remote.core_device.display_service import DisplayService
        from pymobiledevice3.remote.userspace_tunnel import UserspaceRsdTunnel
        from pymobiledevice3.services.mobile_image_mounter import auto_mount

        udid = self.saved.get("udid")
        if not udid:
            raise Problem("Chưa ghép nối. Cắm cáp và bấm Thiết lập bằng cáp trước.")
        self.say("Đang kết nối qua cáp…" if usb else "Đang tìm iPhone trên wifi…")
        tunnel = UserspaceRsdTunnel(serial=udid, autopair=False, remotepairing=not usb)
        try:
            async with asyncio.timeout(45):
                rsd = await tunnel.aopen()
            # Công cụ này mất mỗi lần iPhone khởi động lại
            if DisplayService.SERVICE_NAME not in (rsd.peer_info or {}).get("Services", {}):
                self.say("iPhone vừa khởi động lại, đang chuẩn bị lại công cụ…")
                with contextlib.suppress(AlreadyMountedError):
                    await auto_mount(rsd)
                await tunnel.aclose()
                async with asyncio.timeout(45):
                    rsd = await tunnel.aopen()
            self.say("Đang mở màn hình iPhone…")
            await self._view(rsd)
            raise Problem("Mất kết nối với iPhone. Mở khoá iPhone rồi kết nối lại.")
        finally:
            with contextlib.suppress(Exception):
                await asyncio.wait_for(tunnel.aclose(), 8)

    async def _view(self, rsd) -> None:
        from pymobiledevice3.remote.core_device.display_service import DisplayService

        port = free_port()
        self.server = viewer_class()(rsd, bind="127.0.0.1", http_port=port, audio_default_on=False)
        serving = asyncio.create_task(self.server.serve())
        self.fps = self.fps_peak = 0
        frames, since = 0, time.monotonic()
        try:
            while not serving.done():
                # Số hình iPhone thật sự gửi tới mỗi giây, đếm trước khi giải mã
                now = time.monotonic()
                if now - since >= 1:
                    total = self.server._rtp_frames_received
                    self.fps = max(0, round((total - frames) / (now - since)))
                    self.fps_peak = max(self.fps_peak, self.fps)
                    frames, since = total, now
                if self.phase != "live" and await listening(port):
                    self.viewer_url = f"http://127.0.0.1:{port}/"
                    self.phase = "live"
                    self.say("Đang điều khiển.")
                    open_window(self.viewer_url, 560, 1000)
                await asyncio.sleep(0.3)
            await serving
        finally:
            log.info("peak fps received: %d", self.fps_peak)
            if not serving.done():
                serving.cancel()
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await serving
            # Để iPhone tắt dấu đang chia sẻ màn hình và trả lại camera, micro
            with contextlib.suppress(Exception):
                await asyncio.wait_for(DisplayService.stop_all_streams(rsd), 6)

    def in_use(self) -> bool:
        if time.monotonic() - self.seen < IDLE_QUIT:
            return True
        return bool(self.server is not None and self.server._subscribers)


def free_port() -> int:
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


async def listening(port: int) -> bool:
    try:
        _, writer = await asyncio.open_connection("127.0.0.1", port)
    except OSError:
        return False
    writer.close()
    return True


_viewer_class = None


def viewer_class():
    """Trình xem của pymobiledevice3, thêm cuộn chuột, nút tiếng Việt và phím kiểu Windows."""
    global _viewer_class
    if _viewer_class:
        return _viewer_class
    from pymobiledevice3.remote.core_device import screen_stream as ss

    def swap(source: bytes, old: bytes, new: bytes) -> bytes:
        if source.count(old) != 1:
            raise RuntimeError(f"viewer changed upstream: {old!r}")
        return source.replace(old, new)

    # Bản gốc giữ phím ? để mở trợ giúp, nên không gõ được dấu hỏi vào iPhone
    js = swap(ss.VIEWER_JS_TEMPLATE, b"if (e.key === '?' &&", b"if (false &&")
    ss.VIEWER_JS_TEMPLATE = js + b"\n" + (HERE / "viewer_extra.js").read_bytes()
    ss.VIEWER_CSS += b"\n" + (HERE / "viewer_extra.css").read_bytes()
    ss.VIEWER_HTML = swap(ss.VIEWER_HTML, b"<title>pymobiledevice3 screen</title>", "<title>Brimcast Điều khiển</title>".encode())

    start = ss.DisplayService.start_video_stream

    async def start_and_log(self, *args, **kwargs):
        answer = await start(self, *args, **kwargs)
        config = (answer.get("connection") or {}).get("streamConfig") or {}
        picked = {k: v for k, v in config.items() if any(w in k.lower() for w in ("rate", "fps", "width", "height", "codec"))}
        log.info("video stream config: %s", picked)
        return answer

    ss.DisplayService.start_video_stream = start_and_log

    class Viewer(ss.ScreenStreamServer):
        def _refuse_request(self, headers):
            # Chặn trang web lạ trỏ tên miền của nó về máy này
            if headers.get("host", "") != f"127.0.0.1:{self._http_port}":
                return b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            return super()._refuse_request(headers)

    _viewer_class = Viewer
    return Viewer


def find_browser() -> str | None:
    roots = [os.environ.get(k) for k in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")]
    for tail in (r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe"):
        for root in filter(None, roots):
            if (Path(root) / tail).is_file():
                return str(Path(root) / tail)
    return None


def open_window(url: str, width: int, height: int) -> None:
    if os.environ.get("BRIMCAST_NO_WINDOW"):
        return
    browser = find_browser()
    if browser:
        subprocess.Popen([browser, f"--app={url}", f"--window-size={width},{height}"])
    else:
        import webbrowser

        webbrowser.open(url)


def make_app(ctl: Controller, token: str, port: int):
    from fastapi import FastAPI, Request
    from fastapi.responses import HTMLResponse, JSONResponse

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    page = (HERE / "setup.html").read_text(encoding="utf-8")

    @app.middleware("http")
    async def guard(request: Request, call_next):
        given = request.headers.get("x-token") or request.query_params.get("t") or ""
        if request.headers.get("host") != f"127.0.0.1:{port}" or not secrets.compare_digest(given.encode(), token.encode()):
            return JSONResponse({"error": "forbidden"}, 403)
        ctl.seen = time.monotonic()
        return await call_next(request)

    @app.get("/")
    async def index():
        return HTMLResponse(page.replace("__TOKEN__", token), headers={"Cache-Control": "no-store"})

    @app.get("/state")
    async def state():
        return ctl.state()

    @app.post("/setup")
    async def setup():
        ctl.start("setup", ctl.setup)
        return ctl.state()

    @app.post("/connect/{how}")
    async def connect(how: str):
        ctl.start("connecting", lambda: ctl.connect(how == "usb"))
        return ctl.state()

    @app.post("/open")
    async def reopen():
        if ctl.viewer_url:
            open_window(ctl.viewer_url, 560, 1000)
        return ctl.state()

    @app.post("/stop")
    async def stop():
        await ctl.stop()
        return ctl.state()

    return app


async def main() -> None:
    import uvicorn

    port, token = free_port(), secrets.token_urlsafe(24)
    ctl = Controller()
    server = uvicorn.Server(uvicorn.Config(make_app(ctl, token, port), host="127.0.0.1", port=port, log_config=None, access_log=False))
    serving = asyncio.create_task(server.serve())
    url = f"http://127.0.0.1:{port}/?t={token}"
    while not server.started and not serving.done():
        await asyncio.sleep(0.05)
    if os.environ.get("BRIMCAST_NO_WINDOW"):
        print(url, flush=True)
    open_window(url, 520, 640)
    while ctl.in_use() and not serving.done():
        await asyncio.sleep(2)
    await ctl.stop()
    server.should_exit = True
    await serving


def selftest() -> None:
    """Nạp mọi phần cần dùng mà không cần iPhone."""
    import pymobiledevice3.remote.userspace_tunnel  # noqa: F401
    import pymobiledevice3.services.amfi  # noqa: F401
    import pymobiledevice3.services.cryptexd  # noqa: F401
    import pymobiledevice3.services.mobile_image_mounter  # noqa: F401
    import pymobiledevice3.usbmux  # noqa: F401

    viewer_class()
    print("selftest ok", sys.version.split()[0])


if __name__ == "__main__":
    DATA.mkdir(parents=True, exist_ok=True)
    handler = logging.handlers.RotatingFileHandler(LOG, maxBytes=2_000_000, backupCount=1, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s", handlers=[handler])
    # pythonw không có stdout, stderr
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")
    if "--selftest" in sys.argv:
        selftest()
    else:
        try:
            asyncio.run(main())
        except Exception:
            log.exception("fatal")
            raise
