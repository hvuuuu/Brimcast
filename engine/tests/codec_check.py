#!/usr/bin/env python3
"""Phát thẳng kiểu YouTube qua mạng chậm: có cả H.264 lẫn VP9, trình phát phải hạ cỡ hình mà hình vẫn chạy.
Dùng: codec_check.py <lệnh chạy engine...> ; cần ffmpeg có libvpx. MBPS: tốc độ mạng giả, mặc định 6."""
import functools, http.server, json, os, pathlib, subprocess, sys, tempfile, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fake_iphone import YouTube
D = pathlib.Path(tempfile.mkdtemp()); MBPS = float(os.environ.get("MBPS", 6)); SEC = 30
# tên: (kiểu nén trong playlist, rộng, cao, kb/giây, tham số ffmpeg)
AVC, VP9 = ["libx264", "-preset", "ultrafast", "-sc_threshold", "0"], ["libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1"]
V = {"avc480": ("avc1.4d401f", 854, 480, 1000, AVC), "avc1080": ("avc1.640028", 1920, 1080, 4000, AVC),
     "vp720": ("vp09.00.31.08", 1280, 720, 2000, VP9), "vp1440": ("vp09.00.50.08", 2560, 1440, 9000, VP9)}
def hls(d, src, *enc):
    (D / d).mkdir(); subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", src, *enc, "-f", "hls", "-hls_time", "5", "-hls_playlist_type", "vod",
                                     "-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", "init.mp4", "p.m3u8"], cwd=D / d, check=True)
for n, (_, w, h, k, enc) in V.items(): hls(n, f"testsrc2=s={w}x{h}:r=30:d={SEC}", "-c:v", *enc, "-b:v", f"{k}k", "-g", "150", "-keyint_min", "150", "-pix_fmt", "yuv420p")
hls("a", f"sine=d={SEC}", "-c:a", "aac")
class Slow(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def copyfile(self, src, dst):
        try:
            while d := src.read(16384): dst.write(d); time.sleep(len(d) * 8 / MBPS / 1e6)
        except OSError: pass
web = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Slow, directory=D)); threading.Thread(target=web.serve_forever, daemon=True).start()
class Mixed(YouTube):
    def playlist(self, url):
        if url.endswith("master.m3u8"):
            return '#EXTM3U\n#EXT-X-MEDIA:URI="mlhls://localhost/x/a/a.m3u8",TYPE=AUDIO,GROUP-ID="a",NAME="Default",DEFAULT=YES,AUTOSELECT=YES\n' + "".join(
                f'#EXT-X-STREAM-INF:BANDWIDTH={k * 1100},CODECS="{c},mp4a.40.2",RESOLUTION={w}x{h},FRAME-RATE=30,AUDIO="a"\nmlhls://localhost/x/{n}/v.m3u8\n' for n, (c, w, h, k, _) in V.items())
        d = url.split("/")[-2]; base = f"{self.web}/{d}"
        return "".join((f"{base}/{l}" if l and l[0] != "#" else l.replace('URI="', f'URI="{base}/')) + "\n" for l in (D / d / "p.m3u8").read_text().splitlines())
fails = []
for size, pick, want in (("3840x2160@60", 0, "VP9 up to 1440p"), ("1920x1080@60", 0, "H.264 up to 1080p"), ("3840x2160@60", 1080, "H.264 1080p"), ("1920x1080@60", 720, "VP9 720p")):
    ev, log = [], []
    e = subprocess.Popen([*sys.argv[1:], "-km", "-n", "Brimcast", "-nh", "-hls", "-reset", "0", "-s", size, "-kmo", "youtube-height", str(pick)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    def read():
        for b in e.stdout:
            l = b.decode("utf-8", "replace").rstrip(); log.append(l)
            if l.startswith("@KM "): ev.append(json.loads(l[4:]))
    threading.Thread(target=read, daemon=True).start()
    for _ in range(300):
        if any(x["ev"] == "ready" for x in ev): break
        time.sleep(.1)
    y = Mixed(type("P", (), {"host": "127.0.0.1", "port": next(x["port"] for x in ev if x["ev"] == "ready")}), D, f"http://127.0.0.1:{web.server_port}")
    time.sleep(12); seen = len(ev); time.sleep(12)
    st = [x["shown"] for x in ev[seen:] if x["ev"] == "stats"]; names = [n for n in V if any(f"media_playlist /{n}/" in l for l in log)]
    for ok, msg in ((len(st) > 8 and min(st) > 20, f"{size}, chon {pick or 'tu dong'}: hinh chay deu qua mang {MBPS:.0f} Mb/s, it nhat {min(st, default=0):.0f} khung/giay"),
                    (names and len({V[n][4][0] for n in names}) == 1 and (not pick or len(names) == 1), f"chi dung mot kieu nen: {names}"), (any(f"using {want}" in l for l in log), f"chon {want}")):
        print(("  dat  " if ok else "  LOI  ") + msg, flush=True); ok or fails.append(msg)
    e.kill(); e.wait()
print(f"{len(fails)} loi"); sys.exit(bool(fails))
