"""Server chạy app DMS trên máy (local).

    python tools/serve.py              # http://127.0.0.1:5173, tự mở trình duyệt
    python tools/serve.py 5173 --no-browser

- Chỉ nghe trên 127.0.0.1: máy khác trong mạng không truy cập được
  (data/customers.js chứa thông tin khách hàng thật).
- Gửi Cache-Control: no-cache: sửa code/dữ liệu xong chỉ cần F5.
- Nếu cổng 5173 đã có Hệ thống DMS đang chạy thì chỉ mở trình duyệt.
  Giữ cố định cổng 5173 vì dữ liệu thử (lịch, lượt thăm, ảnh) lưu theo
  địa chỉ trang: đổi cổng là trình duyệt coi như một trang khác, không thấy dữ liệu cũ.
"""
import functools
import http.server
import socket
import sys
import threading
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = "127.0.0.1"
DEFAULT_PORT = 5173

# Không phục vụ công cụ, file Excel gốc, git, cấu hình, tài liệu
BLOCKED_PREFIXES = ("tools/",)
BLOCKED_SUFFIXES = (".xlsx", ".xls", ".py", ".md", ".log", ".json", ".bat")


class Server(http.server.ThreadingHTTPServer):
    # Trang tải ~40 file song song; hàng chờ mặc định (5) làm Windows từ chối kết nối.
    request_queue_size = 128
    daemon_threads = True
    allow_reuse_address = False


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _blocked(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0].lstrip("/").lower()
        return (path.startswith(BLOCKED_PREFIXES) or path.endswith(BLOCKED_SUFFIXES)
                or any(p.startswith(".") for p in path.split("/") if p))

    def do_GET(self):
        if self._blocked():
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        if self._blocked():
            self.send_error(404)
            return
        super().do_HEAD()

    def log_message(self, fmt, *args):
        # Chỉ in lỗi, không in từng file tải (đỡ rối cửa sổ)
        if len(args) > 1 and str(args[1])[:1] in "45":
            super().log_message(fmt, *args)


def port_in_use(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((HOST, port)) == 0


def is_dms(port):
    try:
        with urllib.request.urlopen(f"http://{HOST}:{port}/", timeout=2) as r:
            return "Hệ thống DMS" in r.read(4000).decode("utf-8", "ignore")
    except Exception:
        return False


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    open_browser = "--no-browser" not in sys.argv
    port = int(args[0]) if args else DEFAULT_PORT
    url = f"http://{HOST}:{port}/"

    if port_in_use(port):
        if is_dms(port):
            print(f"Hệ thống DMS đang chạy sẵn: {url}")
            if open_browser:
                webbrowser.open(url)
            return
        print(f"Cổng {port} đang bị chương trình khác dùng. Tắt chương trình đó, "
              f"hoặc chạy với cổng khác: python tools/serve.py 5180")
        sys.exit(1)

    if not (ROOT / "data" / "customers.js").exists():
        print("Chưa có dữ liệu khách hàng. Chạy trước: python tools/import_dm_kh.py")

    handler = functools.partial(Handler, directory=str(ROOT))
    with Server((HOST, port), handler) as httpd:
        print("=" * 52)
        print(f"  HỆ THỐNG DMS đang chạy: {url}")
        print("  Giữ cửa sổ này mở trong lúc dùng.")
        print("  Tắt: đóng cửa sổ hoặc nhấn Ctrl+C.")
        print("=" * 52, flush=True)
        if open_browser:
            threading.Timer(0.8, lambda: webbrowser.open(url)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nĐã tắt Hệ thống DMS.")


if __name__ == "__main__":
    main()
