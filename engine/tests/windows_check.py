"""Chạy engine đã đóng gói trên Windows (hoặc Wine), chụp màn hình và đo vùng có hình.
Dùng: python windows_check.py <thư mục engine> <thư mục samples> <thư mục kết quả>
Trên Linux: đặt BRIMCAST_WINE là lệnh gọi wine, và DISPLAY."""
import json, os, pathlib, queue, subprocess, sys, threading, time
from PIL import ImageGrab

eng, samples, out = (pathlib.Path(p).resolve() for p in sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)
WINE = os.environ.get("BRIMCAST_WINE")
W32 = (lambda p: "Z:" + str(p).replace("/", "\\")) if WINE else str       # đường dẫn kiểu Windows
plug = W32(eng / "lib/gstreamer-1.0")
env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("GST_", "GIO_", "MSYS", "MINGW"))}
if not WINE: win = os.environ["SystemRoot"]; env["PATH"] = rf"{win}\System32;{win}"
env.update(LANG="vi_VN.UTF-8", GST_PLUGIN_PATH=plug, GST_PLUGIN_SYSTEM_PATH=plug, GST_PLUGIN_SCANNER=W32(eng / "bin/gst-plugin-scanner.exe"),
           GST_REGISTRY=W32(out / "registry.bin"), GIO_MODULE_DIR=W32(eng / "lib/gio/modules"), GST_DEBUG="2", GST_DEBUG_NO_COLOR="1")
exe = ([WINE] if WINE else []) + [str(eng / "bin/brimcast-engine.exe")]
NOWIN = {} if WINE else {"creationflags": 0x08000000}
fails = []
def check(ok, msg):
    print(("  dat  " if ok else "  LOI  ") + msg, flush=True)
    if not ok: fails.append(msg)

class Run:
    def __init__(self, name, *args):
        self.log = open(out / f"{name}.log", "w", encoding="utf-8"); self.ev = []; self.q = queue.Queue()
        self.p = subprocess.Popen([*exe, "-km", "-n", "Brimcast thử", "-nh", "-vs", "d3d11videosink", "-FPSdata", *args], stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env, cwd=eng / "bin", **NOWIN)
        threading.Thread(target=self.read, daemon=True).start()
    def read(self):
        for b in self.p.stdout:
            l = b.decode("utf-8", "replace").rstrip(); self.log.write(l + "\n"); self.log.flush()
            if l.startswith("@KM "): self.ev.append(json.loads(l[4:]))
    def send(self, l): self.p.stdin.write((l + "\n").encode()); self.p.stdin.flush()
    def last(self, ev): return next((e for e in reversed(self.ev) if e["ev"] == ev), None)
    def wait(self, f, t):
        end = time.time() + t
        while time.time() < end and self.p.poll() is None:
            if f(self): return True
            time.sleep(.1)
        return bool(f(self))
    def quit(self):
        t = time.time(); self.send("quit")
        try: rc = self.p.wait(8)
        except subprocess.TimeoutExpired: self.p.kill(); rc = "treo"
        return rc, time.time() - t

def bright_box(im):
    """Khung chữ nhật chứa mọi điểm không đen, theo tỉ lệ màn."""
    b = im.convert("L").point(lambda v: 255 if v > 40 else 0).getbbox()
    w, h = im.size
    return (0, 0, 0, 0) if not b else (b[0] / w, b[1] / h, b[2] / w, b[3] / h)
def soon(f, t=20):
    """Máy CI giải mã 4K H.265 bằng CPU nên chừng một giây mới lên một khung: đợi tới khi đúng, tối đa t giây."""
    end = time.time() + t
    while True:
        v = f()
        if v or time.time() > end: return v
        time.sleep(.5)
def shot(name):
    im = ImageGrab.grab(xdisplay=os.environ.get("DISPLAY")); im.save(out / f"{name}.png"); return im

m = subprocess.run([*exe, "-km-monitors"], env=env, capture_output=True, cwd=eng / "bin", timeout=60)
print(m.stdout.decode("utf-8", "replace")[:600], m.stderr.decode("utf-8", "replace")[:600], "rc", m.returncode)
mons = json.loads(next(l for l in m.stdout.decode("utf-8").splitlines() if l.startswith("@KM "))[4:])["list"]
check(m.returncode == 0 and len(mons) > 0 and mons[0]["w"] > 0, f"liet ke man hinh: {[(x['id'], x['w'], x['h'], x['hz'], len(x['modes'])) for x in mons]}")
W, H = mons[0]["w"], mons[0]["h"]; da = W / H
# ưu tiên một chế độ 16:9 để thử luôn phần đổi chế độ màn
wide = sorted([x for x in mons[0]["modes"] if abs(x[0] / x[1] - 16 / 9) < .01], key=lambda x: -x[0] * x[1])
want = next((x for x in wide if x[1] == 1080), wide[0] if wide else None)
disp = f"{want[0]}x{want[1]}@{want[2]}" if want else "keep"
if want: da = want[0] / want[1]

def expect(cw, ch):         # hình cw×ch vừa khung màn da
    a = cw / ch; w, h = (1, da / a) if a > da else (a / da, 1)
    return ((1 - w) / 2, (1 - h) / 2, (1 + w) / 2, (1 + h) / 2)
def near(a, b, tol=.012): return all(abs(x - y) <= tol for x, y in zip(a, b))
def fmt(b): return "(" + ", ".join(f"{x:.3f}" for x in b) + ")"

CASES = [("video", ["-s", "1920x1080@60", "-fps", "60"], {"auto": (16, 9), "fit": (1572, 884), "fill": (16, 9)}),
         ("film", ["-s", "1920x1080@60", "-fps", "60"], {"auto": (1572, 658), "fill": (da, 1)}),
         ("full", ["-s", "1920x1080@60", "-fps", "60"], {"auto": (da, 1), "fill": (da, 1), "stretch": (da, 1)}),
         ("portrait", ["-s", "1920x1080@60", "-fps", "60"], {"auto": (498, 1080)}),
         ("video4k", ["-s", "3840x2160@60", "-fps", "60", "-h265"], {"auto": (16, 9)})]
CASES += [CASES[-1]] * 2          # bộ giải mã H.265 từng kẹt hẳn, chừng hai lần thì một: chạy lại cho chắc
b120 = bytearray((samples / "video.kmv").read_bytes()); b120[5] = 120      # phát lại nhanh gấp đôi để thử 120 khung mỗi giây
(out / "fast.kmv").write_bytes(b120); r = Run("fast", "-s", "1920x1080@120", "-fps", "120", "-kmo", "demo", W32(out / "fast.kmv"))
check(soon(lambda: max([e["decoded"] for e in r.ev if e["ev"] == "stats"][1:] or [0]) > 90), "nhan va giai ma duoc hon 60 khung moi giay")
print("   moi giay (nhan, giai ma, hien, bo):", [(round(e["rx"]), e["decoded"], round(e["shown"]), e["dropped"]) for e in r.ev if e["ev"] == "stats"]); r.quit(); (out / "fast.kmv").unlink(); time.sleep(1)
for name, args, modes in CASES:
    print(f"== {name}", flush=True)
    r = Run(name, *args, "-hls", "-as", "0", "-kmo", "display", disp, "-kmo", "demo", W32(samples / f"{name}.kmv"))
    check(r.wait(lambda r: (r.last("stats") or {}).get("shown", 0) > 0, 40), "co hinh len man")
    if r.last("stats") is None or r.p.poll() is not None:
        print(f"   engine: {r.p.poll()}; log:\n" + "\n".join("   | " + l[:300] for l in (out / f"{name}.log").read_text("utf-8", "replace").splitlines()[-60:]), flush=True)
        if r.p.poll() is None: r.p.kill()
        continue
    r.wait(lambda r: any(e["ev"] == "crop" for e in r.ev), 6)
    for mode, size in modes.items():
        r.send(f"mode {mode}"); time.sleep(2.5)
        exp = expect(*size)
        if name in ("video", "film") and mode == "fit": exp = expect(1920, 884); x = (1920 - 1572) / 2 / 1920; w = exp[2] - exp[0]; exp = (exp[0] + x * w, exp[1], exp[2] - x * w, exp[3])
        def look(): global im, b; im = shot(f"{name}-{mode}"); b = bright_box(im); return near(b, exp)
        check(soon(look), f"{name}/{mode}: hinh o {fmt(b)}, can {fmt(exp)}, anh {im.size}")
    if name == "full":
        r.send("mode auto"); ok = soon(lambda: r.last("stats")["mode"] == "auto" and r.last("stats")["stretch"] and r.last("stats")["crop"] == [0, 0, 0, 0]); check(ok, f"game khong bi cat mep: {r.last('stats')['crop']}")
    scene = {"full": "game", "portrait": "portrait"}.get(name, "video")
    ok = soon(lambda: r.last("stats")["scene"] == scene); s = r.last("stats"); check(ok, f"nhan ra tinh huong {s['scene']}, can {scene}")
    r.send("mode auto"); other = "video" if scene == "game" else "game"      # kiểu hình của tình huống khác không được ảnh hưởng
    r.send(f"mode-{other} stretch"); time.sleep(1.5); s = r.last("stats"); check(s["mode"] == "auto", f"kieu hinh lan sang tinh huong khac: {s['mode']}")
    r.send(f"mode-{scene} fit"); ok = soon(lambda: r.last("stats")["mode"] == "fit" and r.last("stats")["crop"] == [0, 0, 0, 0]); s = r.last("stats"); check(ok, f"kieu hinh rieng cho {scene}: {s['mode']} {s['crop']}")
    if not ok: print("  ", r.last("video"), "\n   moi giay (giai ma, hien, cho):", [(e["decoded"], round(e["shown"]), e["waiting"]) for e in r.ev if e["ev"] == "stats"], "\n" + "\n".join("   | " + l[:250] for l in (out / f"{name}.log").read_text("utf-8", "replace").splitlines() if not l.startswith("@KM"))[-6000:], flush=True)
    s = r.last("stats"); print("  ", s, r.last("window"))
    check(r.p.poll() is None, "engine van song")
    last = [e["decoded"] for e in r.ev if e["ev"] == "stats"][-3:]; check(any(last), f"bo giai ma con chay: {last}")
    rc, dt = r.quit(); check(rc == 0, f"thoat {rc} sau {dt:.1f}s"); time.sleep(1.2)
    now = shot("restored").size; check(now == (W, H), f"tra lai che do man: {now}")

print("== cua so, tieng, mang", flush=True)
r = Run("idle", "-s", "1920x1080@60", "-hls")           # như lúc chờ iPhone thật, có bật tiếng
check(r.wait(lambda r: r.last("ready"), 30), "san sang nhan iPhone"); port = (r.last("ready") or {}).get("port")
import urllib.request, socket
try:
    c = socket.create_connection(("127.0.0.1", port), 5)
    c.sendall(b"GET /info RTSP/1.0\r\nCSeq: 1\r\nContent-Length: 0\r\nUser-Agent: AirPlay/935\r\n\r\n"); c.settimeout(5)
    a = c.recv(4096); check(b"200 OK" in a, f"tra loi /info: {a[:60]!r}")
except Exception as e: check(False, f"ket noi AirPlay: {e}")
rc, dt = r.quit(); check(rc == 0, f"thoat {rc} sau {dt:.1f}s")

r = Run("window", "-as", "0", "-kmo", "fullscreen", "0", "-kmo", "demo", W32(samples / "video.kmv"))
r.wait(lambda r: any(e["ev"] == "crop" for e in r.ev), 30); time.sleep(1); shot("windowed")
w = r.last("window"); check(bool(w) and not w["fullscreen"] and w["w"] < W, f"che do cua so: {w}")
r.send("fullscreen 1"); time.sleep(1.5); w = r.last("window"); check(w["fullscreen"] and w["w"] == W and w["h"] == H, f"bat toan man hinh: {w}")
# app chết đột ngột: engine phải tự thoát theo
r.p.stdin.close()
try: check(r.p.wait(8) == 0, "tu thoat khi app dong")
except subprocess.TimeoutExpired: r.p.kill(); check(False, "engine con chay sau khi app dong")

print(f"\n{len(fails)} loi"); [print(" -", f) for f in fails]
sys.exit(bool(fails))
