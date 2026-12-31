"""GitHub giả, vừa đủ cho app tìm và tải bản mới từ Releases. Dùng: fake_github.py <thư mục dist> <phiên bản> <cổng>"""
import http.server, json, pathlib, sys
dist, ver, port = pathlib.Path(sys.argv[1]), sys.argv[2], int(sys.argv[3])
OLD, R = "/hvuuuu/kinman/releases", "/hvuuuu/Brimcast/releases"; TAG = f"v{ver}"
ATOM = (f'<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>x</id>'
        f'<link rel="alternate" type="text/html" href="https://github.com{R}/tag/{TAG}"/><title>Brimcast {TAG}</title><content>No content.</content></entry></feed>')

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a): super().__init__(*a, directory=str(dist))
    def text(self, s, kind):
        b = s.encode(); self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        p = self.path.split("?")[0]
        if p.startswith(OLD):       # repo đã đổi tên: GitHub chuyển hướng tên cũ sang tên mới
            self.send_response(301); self.send_header("Location", f"http://127.0.0.1:{port}{self.path.replace(OLD, R, 1)}"); self.send_header("Content-Length", "0"); return self.end_headers()
        if p == f"{R}.atom": return self.text(ATOM, "application/atom+xml")
        if p in (f"{R}/latest", f"/api/v3/repos{R}/latest"): return self.text(json.dumps({"tag_name": TAG}), "application/json")
        if p.startswith(f"{R}/download/{TAG}/"): self.path = "/" + p.rsplit("/", 1)[1]; return super().do_GET()
        self.send_error(404)
http.server.ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
