# HƯỚNG DẪN THƯƠNG HIỆU CHO GIAO DIỆN SFM

> **Nguồn:** màu và font đọc từ giao diện website công ty ngày 21/11/2026. Bộ phận Truyền thông xác nhận trước khi dùng chính thức.
> **Phạm vi:** giao diện mobile (NVKD, GĐKV) và web (GĐKV, GĐTM, Admin) của SFM Phase 1, kể cả mockup. Chỉ dùng quy tắc màu, font, tương phản. Không dùng tên hay logo công ty thật trong mockup và tài liệu, dùng placeholder chung.
> **Ưu tiên:** dùng ngoài trời (nắng, một tay, găng tay): chữ lớn, tương phản cao, ô chạm lớn.

---

## 1. Bảng màu

### 1.1 Màu thương hiệu và trung tính

| Vai trò | Mã màu | Dùng cho |
|---|---|---|
| Đỏ thương hiệu | `#ED2217` | **Chỉ cho nút chính** (chữ trắng 20px đậm). Gạch nhấn ngắn, biểu tượng chủ đạo |
| Chữ chính | `#222529` | Chữ thân, tiêu đề |
| Chữ phụ | `#5F656D` | Chú thích, nhãn, giờ, khoảng cách |
| Đường kẻ | `#D9D9D9` | Viền thẻ, đường phân cách |
| Nền khối | `#EBEBEB` | Nền khối thông tin, ô nhập |
| Nền chính | `#FFFFFF` | Nền màn hình |

### 1.2 Màu trạng thái (chữ trên nền)

| Ý nghĩa | Chữ | Nền | Ví dụ |
|---|---|---|---|
| Thành công | `#14632D` | `#E3F4E8` | Hợp lệ, đã duyệt, đã đồng bộ |
| Cảnh báo | `#7A4B00` | `#FFF1CC` | Cần xác minh, chờ rà soát, chờ duyệt |
| Thông tin | `#1B4FA3` | `#E2ECFB` | Đang xử lý, chuyển cấp, nháp |
| Lỗi | `#A3130B` | `#FDE3E1` | Không hợp lệ, bị từ chối, mất GPS |

- Trạng thái luôn kèm **chữ** (và biểu tượng), không chỉ dựa vào màu.
- Ánh xạ trạng thái check-in: Hợp lệ → thành công; Cần xác minh, Chờ rà soát → cảnh báo; Không hợp lệ → lỗi.

### 1.3 Độ tương phản (WCAG, đã tính)

| Cặp màu | Tỷ lệ | Kết luận |
|---|---|---|
| `#222529` trên trắng | 15,39 : 1 | Mọi cỡ chữ |
| `#5F656D` trên trắng | 5,88 : 1 | Mọi cỡ chữ |
| `#5F656D` trên `#EBEBEB` | 4,94 : 1 | Mọi cỡ chữ |
| Trắng trên `#ED2217` | 4,34 : 1 | **Chỉ chữ lớn đậm** (nút chính, ≥ 20px đậm). Không dùng cho chữ thân |
| `#14632D` trên `#E3F4E8` | 6,44 : 1 | Đạt |
| `#7A4B00` trên `#FFF1CC` | 6,60 : 1 | Đạt |
| `#1B4FA3` trên `#E2ECFB` | 6,54 : 1 | Đạt |
| `#A3130B` trên `#FDE3E1` | 6,50 : 1 | Đạt |
| `#D9D9D9` trên trắng | 1,41 : 1 | Chỉ cho đường kẻ, không cho chữ |

**Quy tắc:** không dùng `#ED2217` cho đoạn chữ, tiêu đề hay liên kết. Chữ lỗi dùng `#A3130B`.

---

## 2. Font chữ

| Vai trò | Font | Độ đậm |
|---|---|---|
| Toàn bộ giao diện | **Be Vietnam Pro** | 700 tiêu đề và nút, 600 nhấn, 400 thân |
| Phương án thay thế | Mulish | 700 / 400 |

- Cả hai có giấy phép mở (SIL OFL). Lưu file font trong `brand/fonts/`.
- Câu thử dấu: *"Ưu tiên an toàn – Đảm bảo đúng quy trình – Kiểm soát rủi ro"*.

### Cỡ chữ gợi ý

| Thành phần | Mobile | Web |
|---|---|---|
| Tiêu đề màn hình | 24px, 700 | 24px, 700 |
| Nội dung | 16–18px, 400 | 14–16px, 400 |
| Nhãn, chú thích | 14px, 400 | 13px, 400 |
| Chữ nút chính | 20px, 700 | 16px, 700 |

---

## 3. Thành phần giao diện

### 3.1 Kích thước chạm (mobile)
- Ô chạm tối thiểu **48 × 48px**, khoảng cách giữa các ô ≥ 8px.
- Nút chính **cao 56px**, rộng hết bề ngang, nền `#ED2217`, chữ trắng 20px đậm. Mỗi màn hình tối đa **một** nút chính.
- Nút phụ: nền trắng, viền `#D9D9D9`, chữ `#222529`, cao 48px.
- Thao tác thường dùng (check-in, ghi nhận) đặt ở vùng ngón cái, nửa dưới màn hình.

### 3.2 Nhãn trạng thái (badge)
- Bo tròn, chữ 14px đậm 600, nền và chữ theo mục 1.2, kèm biểu tượng khi cần.

### 3.3 Thẻ và khối thông tin
- Nền trắng, viền `#D9D9D9`, bo góc 12px. Khối nhấn nhẹ dùng nền `#EBEBEB`.
- **Lưu ý:** nền `#EBEBEB`, viền trái 6px `#1B4FA3`. **Cảnh báo/lỗi:** dùng cặp màu mục 1.2.

### 3.4 Bản đồ (W01, lớp bản đồ)
- Chấm và biểu tượng điểm phân biệt bằng **hình dạng và nhãn**, không chỉ bằng màu (đại lý, showroom, kho, NVKD, điểm tiềm năng, đại lý đang mở mới, công trình).
- Trạng thái NVKD trên bản đồ dùng màu trạng thái mục 1.2.

---

## 4. Dùng ngoài trời
- Nền trắng, chữ `#222529`, tránh chữ xám nhạt và nền màu đậm lớn.
- Không đặt thông tin quan trọng chỉ ở dạng chữ nhỏ hoặc màu nhạt.
- Một việc chính mỗi màn hình, ít bước, thao tác được bằng một tay.

## 5. Dữ liệu mockup
- Dữ liệu trong mockup là dữ liệu minh họa. Không dùng tên người, tên công ty, số liệu thật.
- Chỗ chưa có dữ liệu dùng `[IT điền]` hoặc `[__]`.
