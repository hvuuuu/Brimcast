#!/usr/bin/env python3
"""Chuyển qua lại giữa phản chiếu màn hình và phát thẳng kiểu YouTube, nhiều lần, đủ kiểu canh giờ.
Dùng: switch_check.py <lệnh chạy engine...> ; biến môi trường: SAMPLES, HLS (thư mục có v.m3u8, a.m3u8), PLAYFAIR, ROUNDS"""
import functools, http.server, json, os, queue, random, subprocess, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fake_iphone import Phone, YouTube, discover
S, HLS, PF = os.environ["SAMPLES"], os.environ["HLS"], os.environ["PLAYFAIR"]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=HLS)); threading.Thread(target=web.serve_forever, daemon=True).start()
WEB = f"http://127.0.0.1:{web.server_port}"
log = open(os.environ.get("LOG", "/tmp/switch.log"), "w"); ev = []
e = subprocess.Popen(sys.argv[1:], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
def read():
    for b in e.stdout:
        l = b.decode("utf-8", "replace").rstrip(); log.write(f"{time.time() % 1000:.3f} {l}\n"); log.flush()
        if l.startswith("@KM "): ev.append((time.time(), json.loads(l[4:])))
threading.Thread(target=read, daemon=True).start()
fails = []
def wait(what, f, t):
    end = time.time() + t; t0 = time.time()
    while time.time() < end:
        if e.poll() is not None: break
        if f(): print(f"  dat  {what} ({time.time() - t0:.1f}s)", flush=True); return True
        time.sleep(.05)
    fails.append(what); print(f"  LOI  {what}" + (f"; engine da thoat {e.poll()}" if e.poll() is not None else ""), flush=True); return False
def showing(kind, since):       # đang có hình thật sự lên màn
    return lambda: any(t > since and x["ev"] == "stats" and x["codec"] == kind and x["shown"] > 0 and x["w"] > 0 for t, x in ev)
wait("engine san sang", lambda: any(x["ev"] == "ready" for _, x in ev), 60)
port = next(x["port"] for _, x in ev if x["ev"] == "ready"); random.seed(7)
p = Phone("127.0.0.1", port, PF); t = time.time(); p.mirror(f"{S}/video.kmv"); wait("phan chieu lan dau", showing("h264", t), 15)
for i in range(int(os.environ.get("ROUNDS", 6))):
    print(f"== vong {i + 1}", flush=True)
    rate = [1.5, 1.0, 2.0][i % 3]; start = [15.0, 0.0][i % 2]
    # iPhone mở kết nối YouTube trước, tắt phản chiếu gần như cùng lúc
    th = threading.Timer(random.choice([0, .05, .15, .3]), p.end_mirror); t = time.time()
    y = YouTube(p, HLS, WEB, start, rate, th.start); th.join()
    if not wait(f"video mo len, toc do {rate}, tu giay {start:.0f}", showing("hls", t), 20): break
    time.sleep(2.5); a = y.info(); time.sleep(3); b = y.info(); v = (b.get("position", 0) - a.get("position", 0)) / 3
    wait(f"chay dung toc do: {v:.2f}x o giay {b.get('position', 0):.0f}", lambda: abs(v - rate) < .35 and b.get("position", 0) > start, .1)
    y.rate(0); time.sleep(1); a = y.info(); time.sleep(1.2); b = y.info(); wait("bam dung thi dung", lambda: abs(b["position"] - a["position"]) < .1, .1)
    y.rate(rate); y.scrub(30.0); time.sleep(2); a = y.info(); wait(f"tua toi giay 30 roi chay tiep: {a['position']:.0f}", lambda: 29 < a["position"] < 38, .1)
    t = time.time(); y.leave(); time.sleep(random.choice([0, .02, .2])); p.mirror(f"{S}/{'full' if i % 2 else 'video'}.kmv")
    if not wait("thoat YouTube, phan chieu tu quay lai", showing("h264", t), 15): break
    time.sleep(random.choice([.2, 1]))
fast = int(os.environ.get("FAST", 25))
print(f"== chuyen nhanh {fast} lan", flush=True); bad = 0
for i in range(fast if not fails else 0):
    d = random.choice([0, 0, .005, .01, .02, .04, .08, .15]); th = threading.Timer(d, p.end_mirror); t = time.time()
    y = YouTube(p, HLS, WEB, random.choice([0, 20.0]), random.choice([1.0, 1.5]), th.start); th.join()
    if not wait(f"lan {i + 1}: mo video, tat phan chieu tre {d * 1000:.0f} ms", showing("hls", t), 12): break
    time.sleep(random.choice([0, .3, 1.2])); t = time.time(); y.leave(); time.sleep(random.choice([0, .02, .1])); p.mirror(f"{S}/video.kmv")
    if not wait(f"lan {i + 1}: ve lai phan chieu", showing("h264", t), 12): break
    time.sleep(random.choice([0, .1, .5]))
hid = [x["visible"] for _, x in ev if x["ev"] == "window"]; print("  cua so hien/an:", hid)
t = time.time(); p.end_mirror(); p.close(); wait("ngat ket noi thi an cua so", lambda: any(q > t and x["ev"] == "window" and not x["visible"] for q, x in ev), 6)
e.stdin.write(b"quit\n"); e.stdin.flush()
try: rc = e.wait(8)
except subprocess.TimeoutExpired: rc = "treo"; e.kill()
print(f"  {'dat ' if rc == 0 else 'LOI '} thoat sach ({rc})")
if rc != 0: fails.append(f"thoat {rc}")
print(f"{len(fails)} loi", *fails, sep="\n - "); sys.exit(bool(fails))
