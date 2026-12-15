"""Gắn mã phiên bản (?v=<md5>) cho mọi file CSS/JS nội bộ trong index.html.

    python tools/bust_cache.py

Mỗi khi một file đổi nội dung, mã đổi theo nên trình duyệt (kể cả khi mở
index.html trực tiếp hoặc qua server khác) luôn tải bản mới nhất.
"""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
PATTERN = re.compile(r'((?:src|href)=")((?:css|js|data)/[^"?]+\.(?:css|js))(?:\?v=[0-9a-f]+)?(")')


def version(path: Path) -> str:
    return hashlib.md5(path.read_bytes()).hexdigest()[:8]


def main():
    html = INDEX.read_text(encoding="utf-8")
    count = 0

    def repl(m):
        nonlocal count
        f = ROOT / m.group(2)
        if not f.exists():
            return m.group(0)
        count += 1
        return f"{m.group(1)}{m.group(2)}?v={version(f)}{m.group(3)}"

    INDEX.write_text(PATTERN.sub(repl, html), encoding="utf-8")
    print(f"Đã gắn mã phiên bản cho {count} file trong index.html")


if __name__ == "__main__":
    main()
