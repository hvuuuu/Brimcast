#!/usr/bin/env python3
"""iPhone giả: tìm máy qua mDNS, bắt tay mã hoá rồi phát một file .kmv đúng giao thức AirPlay mirroring.
Dùng: fake_iphone.py <file.kmv> [--host IP --port N] [--name "Kín Màn"] [--seconds 10] --playfair <libplayfair.so>
Chỉ để test engine. libplayfair.so dịch từ lib/playfair của UxPlay: gcc -shared -fPIC -O2 -o libplayfair.so lib/playfair/*.c."""
import argparse, ctypes, hashlib, os, plistlib, socket, struct, sys, threading, time
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

pub = lambda k: k.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
ctr = lambda k, iv: Cipher(algorithms.AES(k), modes.CTR(iv)).encryptor()
sha = lambda *p: hashlib.sha512(b"".join(p)).digest()
def step(s): print("  dat  " + s, flush=True)

# ---------- mDNS ----------
def dns_name(b, o):
    out, jumped = [], None
    while True:
        n = b[o]
        if n & 0xC0 == 0xC0:
            jumped = jumped or o + 2; o = (n & 0x3F) << 8 | b[o + 1]; continue
        o += 1
        if not n: return ".".join(out), jumped or o
        out.append(b[o:o + n].decode("utf-8", "replace")); o += n
def discover(want, timeout=8):
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 255); s.settimeout(1)
    q = lambda name, t: struct.pack(">6H", 0, 0, 1, 0, 0, 0) + b"".join(bytes([len(x)]) + x for x in name) + b"\0" + struct.pack(">HH", t, 0x8001)
    end = time.time() + timeout; found = {}
    while time.time() < end:
        s.sendto(q([b"_airplay", b"_tcp", b"local"], 12), ("224.0.0.251", 5353))
        try:
            while True:
                b, addr = s.recvfrom(9000); qd, an, ns, ar = struct.unpack(">4H", b[4:12]); o = 12
                for _ in range(qd): o = dns_name(b, o)[1] + 4
                for _ in range(an + ns + ar):
                    name, o = dns_name(b, o); t, _c, _ttl, ln = struct.unpack(">HHIH", b[o:o + 10]); o += 10
                    if t == 33: found[name] = (addr[0], struct.unpack(">H", b[o + 4:o + 6])[0])
                    o += ln
        except socket.timeout: pass
        for n, a in found.items():
            if n.startswith(want) and "_airplay" in n: return n, a
    raise SystemExit(f"khong thay may nao ten {want!r}; thay {list(found)}")

class Rtsp:
    def __init__(self, host, port): self.s = socket.create_connection((host, port), 10); self.n = 0; self.lock = threading.Lock(); self.buf = b""
    def __call__(self, method, path, body=b"", ctype="application/octet-stream"):
        with self.lock:
            self.n += 1
            h = f"{method} {path} RTSP/1.0\r\nCSeq: {self.n}\r\nUser-Agent: AirPlay/860.7.1\r\nDACP-ID: 1234567890ABCDEF\r\nActive-Remote: 123456\r\n"
            h += f"Content-Length: {len(body)}\r\n" + (f"Content-Type: {ctype}\r\n" if body else "") + "\r\n"
            self.s.sendall(h.encode() + body)
            while b"\r\n\r\n" not in self.buf: self.more()
            head, self.buf = self.buf.split(b"\r\n\r\n", 1)
            ln = next((int(x.split(b":")[1]) for x in head.split(b"\r\n") if x.lower().startswith(b"content-length")), 0)
            while len(self.buf) < ln: self.more()
            r, self.buf = self.buf[:ln], self.buf[ln:]
            if b" 200 " not in head.split(b"\r\n")[0] + b" ": raise SystemExit(f"LOI {method} {path}: {head[:80]!r}")
            return r
    def more(self):
        d = self.s.recv(65536)
        if not d: raise SystemExit("LOI: may nhan ngat ket noi")
        self.buf += d

def clock(): return time.monotonic() + 1000.0
def q32(t, base=0): return int((t + base) * (1 << 32)) & (1 << 64) - 1
def ntp_server(sock, seen):
    while True:
        try: d, a = sock.recvfrom(256)
        except OSError: return
        if len(d) < 32: continue
        n = struct.pack(">Q", q32(clock(), 2208988800)); seen.append(1)
        sock.sendto(b"\x80\xd3\x00\x07\0\0\0\0" + d[24:32] + n + n, a)

def nals(au):
    i, out = 0, []
    while True:
        j = au.find(b"\0\0\1", i)
        if j < 0: break
        k = au.find(b"\0\0\1", j + 3); e = len(au) if k < 0 else (k - 1 if au[k - 1] == 0 else k)
        out.append(au[j + 3:e]); i = e if k >= 0 else len(au)
    return out

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("file"); ap.add_argument("--host"); ap.add_argument("--port", type=int); ap.add_argument("--name", default="Kín Màn")
    ap.add_argument("--seconds", type=float, default=10); ap.add_argument("--playfair", required=True); a = ap.parse_args()
    if not a.port:
        n, (a.host, a.port) = discover(a.name); step(f"mDNS thay {n!r} o {a.host}:{a.port}")
    r = Rtsp(a.host, a.port)
    info = plistlib.loads(r("GET", "/info")); d = info["displays"][0]
    step(f"/info: {info.get('name')!r}, xin {d['widthPixels']}x{d['heightPixels']}, toi da {d['maxFPS']} fps")

    # pair-setup / pair-verify
    ed, ec = Ed25519PrivateKey.generate(), X25519PrivateKey.generate()
    server_ed = r("POST", "/pair-setup", pub(ed)); assert len(server_ed) == 32
    x = r("POST", "/pair-verify", b"\1\0\0\0" + pub(ec) + pub(ed)); server_ec, enc = x[:32], x[32:]
    secret = ec.exchange(X25519PublicKey.from_public_bytes(server_ec))
    c = ctr(sha(b"Pair-Verify-AES-Key", secret)[:16], sha(b"Pair-Verify-AES-IV", secret)[:16])
    Ed25519PublicKey.from_public_bytes(server_ed).verify(c.update(enc), server_ec + pub(ec))
    r("POST", "/pair-verify", b"\0\0\0\0" + c.update(ed.sign(pub(ec) + server_ec))); step("pair-verify: chu ky hai ben dung")

    # FairPlay
    assert len(r("POST", "/fp-setup", b"FPLY\3\1\1\0\0\0\0\4\2\0\0\xbb")) == 142
    msg3 = b"FPLY\3\1\3\0\0\0\0\x98" + b"\0\x8f\x1a\x9c" + os.urandom(148)
    assert r("POST", "/fp-setup", msg3)[12:] == msg3[144:]; ekey = os.urandom(72)
    pf = ctypes.CDLL(os.path.abspath(a.playfair)); key = ctypes.create_string_buffer(16)
    pf.playfair_decrypt(ctypes.create_string_buffer(msg3, 164), ctypes.create_string_buffer(ekey, 72), key)
    key = sha(key.raw, secret)[:16]; step("fp-setup xong")

    ntp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); ntp.bind(("0.0.0.0", 0)); seen = []
    threading.Thread(target=ntp_server, args=(ntp, seen), daemon=True).start()
    bp = lambda o: plistlib.dumps(o, fmt=plistlib.FMT_BINARY); U = "rtsp://x/1"; B = "application/x-apple-binary-plist"
    r("SETUP", U, bp({"deviceID": "AA:BB:CC:DD:EE:FF", "model": "iPhone17,2", "name": "iPhone của Huy", "ekey": ekey, "eiv": os.urandom(16),
                      "timingProtocol": "NTP", "timingPort": ntp.getsockname()[1], "isScreenMirroringSession": True}), B)
    sid = int.from_bytes(os.urandom(8), "big") >> 1
    port = plistlib.loads(r("SETUP", U, bp({"streams": [{"type": 110, "streamConnectionID": sid}]}), B))["streams"][0]["dataPort"]
    au = plistlib.loads(r("SETUP", U, bp({"streams": [{"type": 96, "ct": 8, "spf": 480, "audioFormat": 0x1000000, "controlPort": 50000, "isMedia": True, "usingScreen": True, "sr": 44100}]}), B))
    assert au["streams"][0]["dataPort"]; r("RECORD", U); step(f"SETUP hinh cong {port}, tieng cong {au['streams'][0]['dataPort']}")

    v = socket.create_connection((a.host, port), 10); v.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    enc = ctr(sha(b"AirPlayStreamKey%d" % sid, key)[:16], sha(b"AirPlayStreamIV%d" % sid, key)[:16])
    b = open(a.file, "rb").read(); hevc, fps, W, H = struct.unpack("<BBHH", b[4:10]); aus, o = [], 10
    while o + 4 <= len(b): n = struct.unpack("<I", b[o:o + 4])[0]; aus.append(nals(b[o + 4:o + 4 + n])); o += 4 + n
    def send(kind, opt, ts, body, extra=b""):
        head = struct.pack("<I", len(body)) + bytes(kind) + bytes(opt) + struct.pack("<Q", ts) + extra
        v.sendall(head.ljust(128, b"\0") + body)
    typ = (lambda n: n[0] >> 1 & 63) if hevc else (lambda n: n[0] & 31)
    PS = (32, 33, 34) if hevc else (7, 8); DROP = PS + ((35, 39, 40) if hevc else (9, 6))
    t0, sent, i, fb = clock(), 0, 0, time.time()
    while clock() - t0 < a.seconds:
        fr = aus[i % len(aus)]; ts = q32(t0 + i / fps)
        ps = {typ(n): n for n in fr if typ(n) in PS}
        if len(ps) == len(PS):
            if hevc: body = b"\0\0\0\0hvc1" + bytes(0x75 - 8) + b"".join(bytes([0xA0 + k, 0, 1]) + struct.pack(">H", len(ps[t])) + ps[t] for k, t in enumerate(PS))
            else: body = b"\1" + ps[7][1:4] + b"\xff\xe1" + struct.pack(">H", len(ps[7])) + ps[7] + b"\1" + struct.pack(">H", len(ps[8])) + ps[8]
            f = struct.pack("<2f", W, H); send((1, 0), (0x1e if hevc else 0x16, 1), ts, body, f + bytes(16) + f + bytes(8) + f)
        vcl = b"".join(struct.pack(">I", len(n)) + n for n in fr if typ(n) not in DROP)
        send((0, 0x10 if i % len(aus) == 0 else 0), (0, 0), ts, enc.update(vcl)); sent += 1; i += 1
        if i % fps == 0:                         # báo cáo mỗi giây như iPhone thật
            send((5, 0), (0, 0), 0, bp({"SentFPS": float(fps), "bitrate": 12345, "name": "x"}))
        if time.time() - fb > 2: fb = time.time(); r("POST", "/feedback")
        w = t0 + i / fps - clock()
        if w > 0: time.sleep(w)
    step(f"da gui {sent} khung, NTP hoi {len(seen)} lan"); assert seen
    v.close(); r("TEARDOWN", U, bp({"streams": [{"type": 110}]}), B); r("TEARDOWN", U, bp({}), B); step("ngat ket noi")
main()
