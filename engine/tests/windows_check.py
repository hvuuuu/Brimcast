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

import glob
cdb = next(iter(glob.glob(r"C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe")), None); print("cdb", cdb, flush=True)
name, args, _ = CASES[4]; stalls = 0
for i in range(18):
    env.pop("GST_DEBUG_FILE", None); env["GST_DEBUG"] = "2"
    if False: env["GST_DEBUG"] = "2,bufferpool:5,basesink:5,videodecoder:5,d3d11*:5,videocrop:5,basetransform:5"; env["GST_DEBUG_FILE"] = str(out / f"dbg{i}.log")
    r = Run(f"{name}{i}", *args, "-hls", "-as", "0", "-kmo", "display", disp, "-kmo", "demo", W32(samples / f"{name}.kmv"))
    st = lambda: [(e["decoded"], round(e["shown"]), e["waiting"]) for e in r.ev if e["ev"] == "stats"]
    stalled = r.wait(lambda r: len(st()) > 3 and all(x[0] == 0 for x in st()[-3:]), 14)
    print(f"== {i} dung={stalled}", st(), [e for e in r.ev if e["ev"] in ("crop", "mode", "video")], flush=True)
    if stalled:
        stalls += 1
        if False:
            L = open(env["GST_DEBUG_FILE"], encoding="utf-8", errors="replace").read().splitlines()
            print("\n".join("   | " + l[:260] for l in L[-70:]), flush=True)
        elif cdb:
            d = subprocess.run([cdb, "-pv", "-p", str(r.p.pid), "-c", "~*kn 24; qd"], capture_output=True, timeout=90).stdout.decode("utf-8", "replace")
            print("\n".join("   # " + l[:170] for l in d.splitlines() if "ModLoad" not in l)[:60000], flush=True)
        if stalls >= 5: r.p.kill(); break
    r.p.kill(); time.sleep(1.5)
