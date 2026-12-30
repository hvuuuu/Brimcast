#!/usr/bin/env python3
"""Tạo file phát thử .kmv (xem định dạng trong km.c). Cần ffmpeg có libx264 và libx265."""
import re, struct, subprocess, sys, pathlib
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
def make(name, W, H, vw, vh, hevc=False, fps=60, sec=4, crf=30):
    x, y = (W - vw) // 2 & ~1, (H - vh) // 2 & ~1
    vf = f"testsrc2=s={vw}x{vh}:r={fps}:d={sec},drawbox=0:0:{vw}:{vh}:color=white:t=6,pad={W}:{H}:{x}:{y}:black,format=yuv420p"
    enc = (["-c:v", "libx265", "-x265-params", f"keyint={fps*sec}:min-keyint={fps*sec}:bframes=0:repeat-headers=1:aud=1:log-level=error"] if hevc
           else ["-c:v", "libx264", "-g", str(fps*sec), "-bf", "0", "-bsf:v", "h264_metadata=aud=insert"])
    fmt = "hevc" if hevc else "h264"
    raw = subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", vf, *enc, "-preset", "medium", "-crf", str(crf), "-f", fmt, "-"],
                         check=True, stdout=subprocess.PIPE).stdout
    aud = b"\x00\x00\x00\x01\x46" if hevc else b"\x00\x00\x00\x01\x09"
    pos = [m.start() for m in re.finditer(re.escape(aud), raw)] + [len(raw)]
    aus = [raw[a:b] for a, b in zip(pos, pos[1:])]
    assert len(aus) == fps * sec, (name, len(aus))
    data = b"KMV1" + struct.pack("<BBHH", hevc, fps, W, H) + b"".join(struct.pack("<I", len(a)) + a for a in aus)
    (out / f"{name}.kmv").write_bytes(data); print(name, W, H, len(data) // 1024, "KB")
make("video", 1920, 884, 1572, 884)          # video 16:9 xem trên iPhone xoay ngang
make("film", 1920, 884, 1572, 658)           # phim 2.39 nằm trong khung 16:9
make("full", 1920, 884, 1920, 884)           # game tràn viền
make("portrait", 498, 1080, 498, 1080)       # iPhone cầm dọc
make("video4k", 3840, 1766, 3140, 1766, hevc=True, sec=2, crf=32)
