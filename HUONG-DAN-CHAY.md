# Hướng dẫn chạy Hệ thống DMS trên máy (local)

## Chạy

1. Nhấp đúp file **`chay-dms.bat`** trong thư mục dự án.
2. Trình duyệt tự mở **http://127.0.0.1:5173**.
3. Giữ cửa sổ đen (cửa sổ server) mở trong lúc dùng. Tắt: đóng cửa sổ đó hoặc nhấn Ctrl+C.

Nhấp đúp lần nữa khi server đang chạy thì chỉ mở thêm tab trình duyệt, không chạy server thứ hai.

Chạy bằng lệnh (tương đương):

```powershell
python tools/serve.py
```

**Cần có:** Python 3 (khi cài nhớ tick "Add python.exe to PATH"), trình duyệt Chrome hoặc Edge.

## Đăng nhập bằng tài khoản thử

Mọi tài khoản thử dùng chung một mật khẩu, ghi trong file `data/test-accounts.js` (đổi được ở đó).

| Tên đăng nhập | Vai trò | Thấy dữ liệu |
|---|---|---|
| `admin` | Quản trị hệ thống | Toàn công ty, mọi menu, gồm Danh mục |
| `gdkv` + số khu vực, ví dụ `gdkv20` | Giám đốc khu vực | Một khu vực (`gdkv20` = Khu vực 20) |
| Mã NVKD, ví dụ `501649` | Nhân viên kinh doanh | Khách hàng, lịch, lượt thăm, thông báo của chính mình |

Số khu vực: 1, 2, 3 · 10, 11, 12 · 20–28 · khu vực Nội Bộ dùng `gdkvnoibo`.
Mã NVKD xem ở menu Nhân viên KD (đăng nhập `admin`).

Đăng xuất: nút Đăng xuất góc phải trên, hoặc biểu tượng cạnh tên ở cuối menu trái.

**Thử nhanh phần giám sát:** đăng nhập `admin` → Danh mục → Cài đặt kiểm tra → **Tạo dữ liệu thử**.
Thông báo sau khi tạo cho biết tên 3 NVKD có lượt thăm thử; tra khu vực của họ ở menu Nhân viên KD,
rồi đăng nhập `gdkv` + số khu vực đó để duyệt, và đăng nhập bằng mã NVKD để xem phản hồi.
Thử xong bấm **Xóa dữ liệu thử**.

**Thử luồng Thăm viếng trên máy tính:**
1. Admin → Danh mục → Cài đặt kiểm tra: tăng "Sai số GPS tối đa khi định vị lại" lên khoảng 5000 (máy tính định vị qua Wi-Fi, sai số lớn).
2. Đăng nhập GĐKV của khu vực có NVKD đó → Lịch thăm viếng: chọn NVKD, bấm ngày hôm nay, chọn tuyến, Lưu.
3. Đăng xuất, đăng nhập bằng mã NVKD đó → Thăm viếng. Cho phép Vị trí và Camera khi trình duyệt hỏi.

## Dữ liệu nằm ở đâu

- **Khách hàng, tuyến:** `data/customers.js`, tạo từ `DM_KH.XLSX`. Sửa Excel xong chạy lại:
  ```powershell
  python tools/import_dm_kh.py
  ```
  Tọa độ đã tra được gộp lại bằng `python tools/geocode_customers.py --offline`.
- **Lịch, lượt thăm, đánh giá, danh mục, ảnh:** lưu trong trình duyệt đang dùng (localStorage và IndexedDB).
  - Chỉ thấy trên đúng trình duyệt đó, ở đúng địa chỉ `http://127.0.0.1:5173`. Mở bằng `localhost:5173` hay cổng khác là một kho dữ liệu khác.
  - Xóa dữ liệu trình duyệt (F12 → Application → Storage → Clear site data) là mất hết.
  - Khi chuyển lên server, dữ liệu sẽ nằm trong cơ sở dữ liệu.

## Bảo mật

- Server chỉ nhận truy cập từ chính máy này (127.0.0.1). Máy khác trong mạng không mở được.
- Server không trả các file Excel gốc, công cụ (`tools/`), tài liệu, git.
- `data/customers.js` chứa thông tin khách hàng thật: không gửi file này ra ngoài, repo GitHub phải để Private.

## Thử trên điện thoại

Camera và GPS trên điện thoại chỉ chạy với trang HTTPS hoặc localhost. Khi chạy local, cách dùng được là
**Android + cáp USB**: bật Gỡ lỗi USB trên điện thoại, mở `chrome://inspect` trên Chrome máy tính,
bật Port forwarding `5173 → 127.0.0.1:5173`, rồi trên điện thoại mở `http://localhost:5173`.
iPhone cần đưa lên server có HTTPS.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| "Không tìm thấy Python" | Cài Python 3, tick "Add python.exe to PATH", chạy lại |
| "Cổng 5173 đang bị chương trình khác dùng" | Tắt chương trình đó, hoặc chạy `python tools/serve.py 5180` (dữ liệu thử ở cổng mới sẽ trống) |
| Trang không có menu mới sau khi cập nhật code | Nhấn F5; vẫn không được thì Ctrl+F5 |
| Thiếu menu Thăm viếng / Danh mục | Menu theo vai trò: Thăm viếng cần tài khoản NVKD (hoặc admin), Danh mục cần admin |
