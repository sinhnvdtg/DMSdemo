"""Lấy tọa độ gần đúng cho khách hàng từ địa chỉ (OpenStreetMap Nominatim).

    python tools/geocode_customers.py            # chạy tiếp từ cache, rồi tạo lại data/customers.js
    python tools/geocode_customers.py --offline  # KHÔNG gửi yêu cầu: chỉ gộp phần đã tra (khi đang chạy dở)

Nguyên tắc:
- Chỉ gửi ĐỊA BÀN (phường/xã, quận/huyện, tỉnh) hoặc TÊN ĐƯỜNG + tỉnh. Không gửi tên
  khách hàng, số nhà, số điện thoại, email.
- Tuân thủ chính sách Nominatim: tối đa 1 yêu cầu/giây, User-Agent riêng, có cache
  (data/geocode_cache.json) nên chạy lại không tra lại; dừng giữa chừng thì chạy tiếp.
- Độ chính xác ghi trong trường `geo`: street (theo tên đường), ward (tâm phường/xã),
  district (tâm quận/huyện), province (tâm tỉnh). Tọa độ chính xác sẽ được cập nhật
  khi NVKD check-in GPS tại điểm bán.
- Kết quả lệch quá xa tâm tỉnh của khách hàng (> MAX_KM) bị loại, dùng cấp thấp hơn.

Dữ liệu © OpenStreetMap contributors, giấy phép ODbL 1.0.
"""
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_JS = ROOT / "data" / "customers.js"
CACHE = ROOT / "data" / "geocode_cache.json"
OUT = ROOT / "data" / "customer_geo.json"

ENDPOINT = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "DMS-internal-geocoder/1.0 (one-off batch, cached)"
DELAY = 1.1          # giây giữa 2 yêu cầu
MAX_KM = 200         # lệch tối đa so với tâm tỉnh
VN_BOX = (8.0, 24.0, 102.0, 110.0)  # lat min/max, lng min/max

ADMIN_CLASSES = {"boundary", "place"}
STREET_CLASSES = {"highway"}

WARD_RE = re.compile(r"^(phường|xã|thị trấn|p\.|x\.|tt\.?)\s*", re.I)
DISTRICT_RE = re.compile(r"^(quận|huyện|thị xã|thành phố|tp\.?|q\.|h\.|tx\.?)\s*", re.I)
NUMBER_RE = re.compile(r"^(số\s*|nhà số\s*|lô\s*\S+\s*)?[\d/\-A-Za-z.]*\d[\d/\-A-Za-z.]*\s+", re.I)
SKIP_PARTS = {"việt nam", "viet nam", "vietnam", "vn"}

ABBR = [
    (re.compile(r"\btp\.?\s*hcm\b|\btp\.?\s*hồ chí minh\b|\bhcm\b", re.I), "Thành phố Hồ Chí Minh"),
    (re.compile(r"^tp\.?\s*", re.I), "Thành phố "),
    (re.compile(r"^q\.\s*", re.I), "Quận "),
    (re.compile(r"^p\.\s*", re.I), "Phường "),
    (re.compile(r"^h\.\s*", re.I), "Huyện "),
    (re.compile(r"^x\.\s*", re.I), "Xã "),
    (re.compile(r"^tx\.?\s*", re.I), "Thị xã "),
    (re.compile(r"^tt\.?\s*", re.I), "Thị trấn "),
]


def expand(part):
    for rx, repl in ABBR:
        part = rx.sub(repl, part)
    return re.sub(r"\s+", " ", part).strip()


def split_address(address):
    parts = [expand(p.strip()) for p in address.replace("​", "").split(",")]
    return [p for p in parts if p and p.lower() not in SKIP_PARTS]


def province_query(city):
    """'TP. HỒ CHÍ MINH' -> 'Thành phố Hồ Chí Minh', 'TỈNH CÀ MAU' -> 'Tỉnh Cà Mau'."""
    c = city.strip().title()
    c = re.sub(r"^Tp\.?\s*", "Thành phố ", c)
    return c.replace("Tỉnh ", "Tỉnh ").strip()


def candidates(address, city):
    """Danh sách (truy vấn, độ chính xác, lớp chấp nhận), từ chi tiết đến thô."""
    parts = split_address(address)
    prov = province_query(city)
    out = []
    ward_idx = next((i for i in range(len(parts) - 1, -1, -1) if WARD_RE.match(parts[i])), None)
    # Tỉnh theo địa chỉ và theo cột City (cột City đã theo địa giới mới sau sáp nhập 2025)
    addr_prov = parts[-1] if parts and re.match(r"^(tỉnh|thành phố)\s", parts[-1], re.I) else ""
    provinces = list(dict.fromkeys([p for p in (addr_prov, prov) if p]))

    def add(query, level, classes):
        if query and all(q != query for q, _, _ in out):
            out.append((query, level, classes))

    street = ""
    if parts:
        street = NUMBER_RE.sub("", parts[0]).strip()
        street = re.sub(r"^(đường|đ\.)\s*", "", street, flags=re.I)
        if len(street) < 4 or WARD_RE.match(street) or DISTRICT_RE.match(street) or street in provinces:
            street = ""

    if ward_idx is not None:
        add(", ".join(parts[ward_idx:]), "ward", ADMIN_CLASSES)
        for p in provinces:                       # bỏ quận/huyện cũ
            add(f"{parts[ward_idx]}, {p}", "ward", ADMIN_CLASSES)
        rest = parts[ward_idx + 1:]
        if len(rest) >= 2 and DISTRICT_RE.match(rest[0]):
            add(", ".join(rest), "district", ADMIN_CLASSES)
    else:
        for p in provinces:
            if street:
                add(f"{street}, {p}", "street", STREET_CLASSES)
        dist = [p for p in parts[1:] if DISTRICT_RE.match(p) and p != parts[-1]]
        if dist:
            add(", ".join([dist[-1], parts[-1]]), "district", ADMIN_CLASSES)
    for p in provinces:
        add(p, "province", ADMIN_CLASSES)
    return out


# ── Nominatim + cache ────────────────────────────────────────
OFFLINE = "--offline" in sys.argv


class NotCached(Exception):
    """Chế độ --offline: truy vấn chưa có trong cache."""


def read_cache():
    if not CACHE.exists():
        return {}
    for _ in range(5):  # file có thể đang được tiến trình khác ghi
        try:
            return json.loads(CACHE.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            time.sleep(1)
    raise RuntimeError("Không đọc được geocode_cache.json")


cache = read_cache()
_last = [0.0]
stats = {"requests": 0}


def save_cache():
    CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")


def search(query):
    """Trả về list kết quả rút gọn [{lat,lng,cls}] (có cache)."""
    key = query.lower()
    if key in cache:
        return cache[key]
    if OFFLINE:
        raise NotCached(query)
    wait = DELAY - (time.time() - _last[0])
    if wait > 0:
        time.sleep(wait)
    params = urllib.parse.urlencode({
        "q": query, "format": "jsonv2", "countrycodes": "vn", "limit": 5, "accept-language": "vi",
    })
    req = urllib.request.Request(f"{ENDPOINT}?{params}", headers={"User-Agent": USER_AGENT})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            break
        except urllib.error.HTTPError as e:
            if e.code in (429, 503):
                time.sleep(60 * (attempt + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            time.sleep(10 * (attempt + 1))
    else:
        raise RuntimeError(f"Không tra được: {query}")
    _last[0] = time.time()
    stats["requests"] += 1
    result = [{"lat": float(r["lat"]), "lng": float(r["lon"]), "cls": r.get("category", "")} for r in raw]
    cache[key] = result
    if stats["requests"] % 25 == 0:
        save_cache()
    return result


def km(a, b):
    lat1, lng1, lat2, lng2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def pick(results, classes, center):
    for r in results:
        if r["cls"] not in classes:
            continue
        if not (VN_BOX[0] <= r["lat"] <= VN_BOX[1] and VN_BOX[2] <= r["lng"] <= VN_BOX[3]):
            continue
        if center and km((r["lat"], r["lng"]), center) > MAX_KM:
            continue
        return r
    return None


def load_customers():
    text = DATA_JS.read_text(encoding="utf-8")
    payload = json.loads(text.split("customers = ", 1)[1].rstrip().rstrip(";"))
    f = {n: i for i, n in enumerate(payload["fields"])}
    return [(r[f["id"]], r[f["address"]], payload["cities"][r[f["city"]]]) for r in payload["rows"]]


def main():
    if not DATA_JS.exists():
        sys.exit("Chạy tools/import_dm_kh.py trước.")
    customers = load_customers()
    total = len(customers)

    # Tâm tỉnh trước, để kiểm tra kết quả chi tiết
    centers = {}
    for city in sorted({c for _, _, c in customers}):
        try:
            r = pick(search(province_query(city)), ADMIN_CLASSES, None)
        except NotCached:
            r = None
        centers[city] = (r["lat"], r["lng"]) if r else None

    geo, levels = {}, {}
    started = time.time()
    for n, (cid, address, city) in enumerate(customers, 1):
        center = centers.get(city)
        try:
            for query, level, classes in candidates(address, city):
                r = pick(search(query), classes, center)
                if r:
                    geo[cid] = [round(r["lat"], 6), round(r["lng"], 6), level]
                    levels[level] = levels.get(level, 0) + 1
                    break
            else:
                levels["none"] = levels.get("none", 0) + 1
        except NotCached:
            # Chưa tra tới: bỏ qua, KHÔNG hạ xuống cấp thô hơn
            levels["pending"] = levels.get("pending", 0) + 1
        if not OFFLINE and (n % 100 == 0 or n == total):
            mins = (time.time() - started) / 60
            print(f"{n}/{total} KH · {stats['requests']} lượt tra mới · {mins:.1f} phút · {levels}", flush=True)

    if not OFFLINE:
        save_cache()
    OUT.write_text(json.dumps(geo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Xong: {len(geo)}/{total} KH có tọa độ -> {OUT.relative_to(ROOT)} · {levels}")

    # Gộp vào data/customers.js
    sys.path.insert(0, str(ROOT / "tools"))
    import import_dm_kh
    import_dm_kh.main()


if __name__ == "__main__":
    main()
