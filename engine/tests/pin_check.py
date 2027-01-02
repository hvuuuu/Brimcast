#!/usr/bin/env python3
"""Thử mã PIN như iPhone thật: ghép nối đúng mã, sai mã, máy quen, máy lạ, và các đường đi vòng không cần mã.
Dùng: pin_check.py <lệnh chạy engine...> ; windows_check.py gọi thẳng check_pin()."""
import hashlib, json, os, pathlib, plistlib, re, secrets, socket, subprocess, sys, tempfile, threading, time
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

MAC = "02:4B:4D:12:34:56"
PL = "application/x-apple-binary-plist"
# nhóm 2048 bit của RFC 5054
N = int("AC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050A37329CBB4A099ED8193E0757767A13DD52312AB4B03310DCD7F48A9DA04FD50"
        "E8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B855F97993EC975EEAA80D740ADBF4FF747359D041D5C33EA71D281E446B14773B"
        "CA97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F87748544523B524B0D57D5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6"
        "AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB694B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73", 16)
g = 2
raw = lambda k: k.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
sha1 = lambda *p: hashlib.sha1(b"".join(p)).digest()
sha512 = lambda *p: hashlib.sha512(b"".join(p)).digest()
big = lambda b: int.from_bytes(b, "big")
by = lambda i: i.to_bytes((i.bit_length() + 7) // 8, "big")
pad = lambda i: i.to_bytes(256, "big")
bp = lambda o: plistlib.dumps(o, fmt=plistlib.FMT_BINARY)

class Link:
    """Một kết nối; trả về (mã trạng thái, nội dung), (0, b"") khi máy nhận ngắt."""
    def __init__(self, host, port): self.s = socket.create_connection((host, port), 10); self.s.settimeout(10); self.n = 0
    def __call__(self, method, path, body=b"", ctype="application/octet-stream", proto="RTSP/1.0", extra=""):
        self.n += 1
        h = f"{method} {path} {proto}\r\n" + (f"CSeq: {self.n}\r\n" if proto == "RTSP/1.0" else "") + extra
        h += f"User-Agent: AirPlay/935\r\nContent-Length: {len(body)}\r\n" + (f"Content-Type: {ctype}\r\n" if body else "") + "\r\n"
        try:
            self.s.sendall(h.encode() + body); b = b""
            while b"\r\n\r\n" not in b:
                d = self.s.recv(65536)
                if not d: return 0, b""
                b += d
            head, b = b.split(b"\r\n\r\n", 1); ln = int((re.search(rb"(?i)content-length: *(\d+)", head) or [0, 0])[1])
            while len(b) < ln: b += self.s.recv(65536)
            return int(head.split()[1]), b
        except OSError: return 0, b""
    def close(self): self.s.close()

class Phone:
    def __init__(self, host, port, ident): self.to = (host, port); self.id = ident; self.ed = Ed25519PrivateKey.generate(); self.c = None
    def connect(self):
        if self.c: self.c.close()
        self.c = Link(*self.to); return self.c("GET", "/info")[0]
    def start(self): return self.c("POST", "/pair-pin-start")[0]
    def step1(self): return self.c("POST", "/pair-setup-pin", bp({"method": "pin", "user": self.id}), PL)
    def step3(self, K):
        iv = bytearray(sha512(b"Pair-Setup-AES-IV", K)[:16]); iv[15] = (iv[15] + 1) & 255
        e = Cipher(algorithms.AES(sha512(b"Pair-Setup-AES-Key", K)[:16]), modes.GCM(bytes(iv))).encryptor(); epk = e.update(raw(self.ed)) + e.finalize()
        return self.c("POST", "/pair-setup-pin", bp({"epk": epk, "authTag": e.tag}), PL)[0]
    def enter(self, code):
        """Gõ mã trên iPhone. 200 là đúng mã."""
        st, b = self.step1()
        if st != 200: return st
        r = plistlib.loads(b); B, salt = big(r["pk"]), r["salt"]; a = big(secrets.token_bytes(32)); A = pow(g, a, N)
        u = big(sha1(pad(A), pad(B))); x = big(sha1(salt, sha1(f"{self.id}:{code}".encode()))); k = big(sha1(by(N), pad(g)))
        S = by(pow(B - k * pow(g, x, N), a + u * x, N)); K = sha1(S, b"\0\0\0\0") + sha1(S, b"\0\0\0\1")
        M = sha1(bytes(p ^ q for p, q in zip(sha1(by(N)), sha1(by(g)))), sha1(self.id.encode()), salt, by(A), by(B), K)
        st, b = self.c("POST", "/pair-setup-pin", bp({"pk": by(A), "proof": M}), PL)
        if st != 200: return st
        assert plistlib.loads(b)["proof"] == sha1(by(A), M, K)
        return self.step3(K)
    def verify(self):
        """Xác minh như mọi lần kết nối; máy lạ thì bước 1 không có nội dung trả về."""
        ec = X25519PrivateKey.generate(); st, x = self.c("POST", "/pair-verify", b"\1\0\0\0" + raw(ec) + raw(self.ed))
        if st != 200 or len(x) != 96: return False
        sec = ec.exchange(X25519PublicKey.from_public_bytes(x[:32]))
        c = Cipher(algorithms.AES(sha512(b"Pair-Verify-AES-Key", sec)[:16]), modes.CTR(sha512(b"Pair-Verify-AES-IV", sec)[:16])).encryptor(); c.update(x[32:])
        return self.c("POST", "/pair-verify", b"\0\0\0\0" + c.update(self.ed.sign(raw(ec) + x[:32])))[0] == 200
    def setup(self):
        return self.c("SETUP", "rtsp://x/1", bp({"deviceID": self.id, "model": "iPhone17,2", "name": "iPhone thử", "ekey": os.urandom(72), "eiv": os.urandom(16), "timingProtocol": "NTP", "timingPort": 9}), PL)[0]

def lan_ip():
    """Địa chỉ của máy này trong mạng: nối vào đó thì engine thấy như máy khác, không phải localhost."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try: s.connect(("192.0.2.1", 9)); return s.getsockname()[0]
    finally: s.close()

def check_pin(port, last_pin, reg, alive, check):
    """last_pin(): mã gần nhất engine báo cho app. Trả về iPhone đã ghép, để thử lại sau khi mở lại engine."""
    ip = lan_ip(); play = lambda extra: (lambda c: (c("GET", "/server-info", proto="HTTP/1.1", extra=extra)[0], c.close())[0])(Link(ip, port))
    sid, host = "X-Apple-Session-ID: 11111111-0000-4000-8000-000000000000\r\n", f"Host: {ip}:{port}\r\n"
    def shown(old):
        for _ in range(50):
            if last_pin() not in (None, old): break
            time.sleep(.1)
        return last_pin()
    def ask(p):
        """Mã mới có thể trùng mã cũ, một phần mười nghìn: khi đó hỏi lại."""
        old = last_pin(); p.start(); return shown(old)
    p = Phone(ip, port, "AA:BB:CC:DD:EE:01"); p.connect()
    st = p.setup(); check(st == 401, f"chua ghep ma ma xin chieu: {st}, can 401")
    st = [play(sid), play(host), play(sid + host)]; check(st == [403] * 3, f"chua ghep ma ma phat thang kieu YouTube: {st}, can 403")
    p.connect(); check(not p.verify(), "may la khong xac minh duoc"); st = p.setup(); check(st == 401, f"may la xin chieu: {st}, can 401")
    p.connect(); code = ask(p); check(bool(re.fullmatch(r"\d{4}", code or "")), f"ma hien tren man: {code}")
    st = p.step3(bytes(40)); check(st == 470 and alive(), f"gui buoc 3 khi chua co buoc 1: {st}, can 470")
    p.connect(); ask(p); a = p.step1()[0]; st = p.step3(bytes(40)); check((a, st) == (200, 470) and alive(), f"bo qua buoc nhap ma: {a}, {st}, can 200, 470")
    ok = p.verify(); st = p.setup(); check(not ok and st == 401, f"bo qua buoc nhap ma roi xin chieu: {ok}, {st}")
    p.connect(); ask(p); p.step1(); st = p.c("POST", "/pair-setup-pin", bp({"pk": pad(N), "proof": bytes(20)}), PL)[0]; check(st == 470 and alive(), f"khoa SRP bang 0: {st}, can 470")
    p.connect(); code = ask(p); st = p.enter(f"{(int(code) + 1) % 10000:04d}"); check(st == 470, f"sai ma: {st}, can 470")
    st = p.enter(code); check(st != 200, f"dung lai ma cu sau khi sai: {st}")
    check(play(sid) == 403, "sai ma thi van khong phat thang duoc")
    p.connect(); code = ask(p); st = p.enter(code); check(st == 200, f"dung ma {code}: {st}")
    ok = p.verify(); st = p.setup(); check(ok and st not in (0, 401), f"ghep xong thi chieu duoc: {ok}, {st}")
    check(reg.exists() and p.id in reg.read_text("utf-8"), "nho may da ghep")
    st = play(sid); check(st == 200, f"ghep xong thi phat thang duoc: {st}")
    return p

def check_again(p, port, check):
    p.to = (p.to[0], port); p.connect(); ok = p.verify(); st = p.setup(); check(ok and st not in (0, 401), f"lan sau khong phai nhap ma nua: {ok}, {st}")
    p.c.close(); time.sleep(.5)
    q = Phone(p.to[0], port, p.id); q.connect(); ok = q.verify(); st = q.setup(); q.c.close(); check(not ok and st == 401, f"may khac gia ma may quen: {ok}, {st}, can 401")

def main():
    fails = []
    def check(ok, msg): print(("  dat  " if ok else "  LOI  ") + msg, flush=True); ok or fails.append(msg)
    reg = pathlib.Path(tempfile.mkdtemp()) / "pin.txt"
    def run():
        ev = []; e = subprocess.Popen([*sys.argv[1:], "-km", "-n", "Brimcast thử", "-nh", "-hls", "-m", MAC, "-pin", "-reg", str(reg)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        def read():
            with open(os.environ.get("LOG", os.devnull), "ab") as log:
                for b in e.stdout:
                    log.write(b); log.flush()
                    if b.startswith(b"@KM "): ev.append(json.loads(b[4:]))
        threading.Thread(target=read, daemon=True).start()
        last = lambda k: next((x for x in reversed(ev) if x["ev"] == k), None)
        for _ in range(300):
            if last("ready") or e.poll() is not None: break
            time.sleep(.1)
        return e, last
    e, last = run(); p = check_pin(last("ready")["port"], lambda: (last("pin") or {}).get("code"), reg, lambda: e.poll() is None, check); e.stdin.close(); e.wait(15)
    e, last = run(); check_again(p, last("ready")["port"], check); e.stdin.close(); e.wait(15)
    print(f"\n{len(fails)} loi"); sys.exit(bool(fails))

if __name__ == "__main__": main()
