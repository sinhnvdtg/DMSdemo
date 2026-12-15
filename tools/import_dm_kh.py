"""Chuyển DM_KH.XLSX thành data/customers.js cho app DMS.

Chạy lại mỗi khi cập nhật file Excel:
    python tools/import_dm_kh.py

Dữ liệu được nén bằng bảng tra (miền, khu vực, NVKD, tỉnh) để file nhẹ hơn.

Chia tuyến (cột Route): mỗi NVKD có ROUTES_PER_REP tuyến. Khách hàng đang cộng tác
của NVKD được sắp theo địa bàn (tỉnh > quận/huyện > phường/xã > đường) rồi chia
liên tiếp thành các tuyến có số khách chênh nhau tối đa 1. Mỗi khách thuộc đúng
một tuyến. Không xếp tuyến cho khách đã ngừng cộng tác hoặc chưa có NVKD.
Kết quả cố định: chạy lại với cùng file Excel cho ra cùng tuyến.
"""
import datetime
import unicodedata
import hashlib
import json
import re
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "DM_KH.XLSX"
OUT = ROOT / "data" / "customers.js"
GEO = ROOT / "data" / "customer_geo.json"  # do tools/geocode_customers.py tạo
ROUTES_PER_REP = 5

REQUIRED = [
    "Customer", "Distribution Channel Name", "Sales group", "Description",
    "Full Name", "Full Address", "City", "Region", "Region Name", "Mobile phone",
    "Sales District", "District name", "E-Mail Address", "Partner Code",
    "Partner Name", "Ngày bắt đầu cộng tác", "Ngày kết thúc cộng tác",
]


def clean(value):
    """Bỏ ký tự vô hình, dấu * đánh dấu nội bộ, khoảng trắng thừa."""
    if value is None:
        return ""
    s = str(value).replace("​", "").replace("﻿", "")
    s = re.sub(r"\*+$", "", s.strip())
    return re.sub(r"\s+", " ", s).strip()


def to_iso(value):
    """'27/06/2023' -> '2023-06-27'; rỗng -> ''."""
    s = clean(value)
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    return f"{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}" if m else ""


def fold(s):
    """Bỏ dấu, chữ thường: để sắp xếp địa chỉ ổn định."""
    s = unicodedata.normalize("NFD", s.replace("đ", "d").replace("Đ", "D"))
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn").lower()


def geo_key(address, city):
    """Khóa địa bàn: tỉnh > quận/huyện > phường/xã > đường (đảo ngược địa chỉ)."""
    parts = [fold(p).strip() for p in address.split(",")]
    parts = [p for p in parts if p and p not in ("viet nam", "vietnam", "vn")]
    return (fold(city), *reversed(parts))


def split_even(items, n):
    """Chia items liên tiếp thành tối đa n nhóm, kích thước chênh nhau tối đa 1."""
    n = min(n, len(items))
    size, extra = divmod(len(items), n) if n else (0, 0)
    out, start = [], 0
    for i in range(n):
        end = start + size + (1 if i < extra else 0)
        out.append(items[start:end])
        start = end
    return out


class Lookup:
    """Bảng tra: lưu mỗi giá trị một lần, bản ghi chỉ giữ chỉ số."""

    def __init__(self):
        self.items, self.index = [], {}

    def add(self, key, item):
        if key not in self.index:
            self.index[key] = len(self.items)
            self.items.append(item)
        return self.index[key]


def main():
    if not SRC.exists():
        sys.exit(f"Không tìm thấy {SRC}")

    wb = openpyxl.load_workbook(SRC, read_only=True, data_only=True)
    rows = wb.active.iter_rows(values_only=True)
    header = [clean(h) for h in next(rows)]
    missing = [c for c in REQUIRED if c not in header]
    if missing:
        sys.exit(f"File thiếu cột: {', '.join(missing)}")
    col = {name: header.index(name) for name in REQUIRED}

    regions, areas, districts, reps, cities = Lookup(), Lookup(), Lookup(), Lookup(), Lookup()
    customers, seen = [], set()

    for r in rows:
        get = lambda name: clean(r[col[name]])
        cid = get("Customer")
        if not cid or cid in seen:
            continue
        seen.add(cid)

        region = regions.add(get("Region"), {"code": get("Region"), "name": get("Region Name")})
        area = areas.add(get("Sales group"), {"code": get("Sales group"), "name": get("Description")})
        district = districts.add(get("Sales District"), {"code": get("Sales District"), "name": get("District name")})
        rep = reps.add(get("Partner Code"), {"code": get("Partner Code"), "name": get("Partner Name")}) if get("Partner Code") else -1
        city = cities.add(get("City"), get("City"))

        customers.append([
            cid,
            get("Full Name"),
            0 if get("Distribution Channel Name") == "Đại lý" else 1,
            region, area, district, rep, city,
            get("Full Address"),
            get("Mobile phone"),
            get("E-Mail Address"),
            to_iso(r[col["Ngày bắt đầu cộng tác"]]),
            to_iso(r[col["Ngày kết thúc cộng tác"]]),
        ])

    # ── Miền theo Khu vực ───────────────────────────────────
    # Mỗi Khu vực thuộc đúng 1 Miền: miền của đa số khách trong khu vực.
    # Cột Region trong Excel có khách ghi lệch miền so với khu vực; giữ giá trị
    # gốc ở trường regionExcel để đối chiếu.
    area_votes = {}
    for c in customers:
        votes = area_votes.setdefault(c[4], {})
        votes[c[3]] = votes.get(c[3], 0) + 1
    area_region = {a: max(v.items(), key=lambda kv: (kv[1], -kv[0]))[0] for a, v in area_votes.items()}
    for area_idx, region_idx in area_region.items():
        areas.items[area_idx]["region"] = region_idx
    region_raw = []
    for c in customers:
        region_raw.append(c[3])
        c[3] = area_region[c[4]]
    moved = sum(1 for c, raw in zip(customers, region_raw) if c[3] != raw)

    # ── Chia tuyến ──────────────────────────────────────────
    f_route = 13  # vị trí cột route trong mỗi bản ghi (thêm ở cuối)
    today = datetime.date.today().isoformat()
    by_rep = {}
    for c in customers:
        c.append(-1)
        active = not c[12] or c[12] > today
        if c[6] >= 0 and active:
            by_rep.setdefault(c[6], []).append(c)

    routes = []
    for rep_idx in sorted(by_rep, key=lambda i: reps.items[i]["code"]):
        rep = reps.items[rep_idx]
        members = sorted(by_rep[rep_idx], key=lambda c: (geo_key(c[8], cities.items[c[7]]), c[0]))
        for no, group in enumerate(split_even(members, ROUTES_PER_REP), start=1):
            idx = len(routes)
            routes.append({"code": f"{rep['code']}-T{no}", "name": f"Tuyến {no}", "rep": rep_idx, "no": no})
            for c in group:
                c[f_route] = idx

    # ── Tọa độ (nếu đã chạy geocode_customers.py) ───────────
    geo = json.loads(GEO.read_text(encoding="utf-8")) if GEO.exists() else {}
    levels = ["street", "ward", "district", "province"]
    for c in customers:
        g = geo.get(c[0])
        c.extend([g[0], g[1], levels.index(g[2])] if g else [None, None, -1])
    for c, raw in zip(customers, region_raw):
        c.append(raw)

    payload = {
        "source": SRC.name,
        "fields": ["id", "name", "channel", "region", "area", "district", "rep", "city",
                   "address", "phone", "email", "startDate", "endDate", "route",
                   "lat", "lng", "geo", "regionExcel"],
        "geoLevels": ["Theo tên đường", "Tâm phường/xã", "Tâm quận/huyện", "Tâm tỉnh/TP"],
        "channels": ["Đại lý", "Showroom"],
        "regions": regions.items,
        "areas": areas.items,
        "districts": districts.items,
        "reps": reps.items,
        "cities": cities.items,
        "routes": routes,
        "rows": customers,
    }

    OUT.parent.mkdir(exist_ok=True)
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    OUT.write_text(
        "/* Tự sinh từ DM_KH.XLSX bởi tools/import_dm_kh.py. KHÔNG sửa tay. */\n"
        f"window.DMS_DATA = window.DMS_DATA || {{}};\nwindow.DMS_DATA.customers = {body};\n",
        encoding="utf-8",
    )
    # Gắn mã phiên bản vào index.html để trình duyệt không dùng bản dữ liệu cũ trong cache
    version = hashlib.md5(OUT.read_bytes()).hexdigest()[:8]
    index = ROOT / "index.html"
    html = index.read_text(encoding="utf-8")
    html = re.sub(r'data/customers\.js(\?v=\w+)?"', f'data/customers.js?v={version}"', html)
    index.write_text(html, encoding="utf-8")

    print(f"Miền theo khu vực: {moved} khách có cột Region trong Excel lệch, đã gán theo khu vực")
    print(f"Đã ghi {len(customers)} khách hàng, {len(reps.items)} NVKD, "
          f"{len(regions.items)} miền, {len(routes)} tuyến, {sum(1 for c in customers if c[14] is not None)} có tọa độ"
          f" -> {OUT.relative_to(ROOT)} "
          f"({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
