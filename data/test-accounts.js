/* ============================================================
   TÀI KHOẢN THỬ — chỉ để chạy thử trên máy (local).
   Đăng nhập hiện kiểm tra ngay trên trình duyệt nên KHÔNG an toàn:
   khi đưa lên server sẽ thay bằng đăng nhập thật (mật khẩu mã hóa,
   kiểm tra ở máy chủ) và bỏ file này.

   Mọi tài khoản thử dùng chung mật khẩu `password` bên dưới.

   - admin              Quản trị hệ thống, thấy toàn công ty
   - gdkv<số khu vực>   Giám đốc khu vực, thấy một khu vực
                        ví dụ gdkv20 = Khu vực 20, gdkv10 = Khu vực 10, gdkvnoibo = Nội Bộ
   - <mã NVKD>          Nhân viên kinh doanh, ví dụ 501649
   GĐKV, NVKD được tạo tự động cho mọi khu vực / mã NVKD trong DM_KH.XLSX.
   Tên GĐKV là tên minh họa (BRAND.md: không dùng tên người thật).
   ============================================================ */
window.DMS_TEST_ACCOUNTS = {
  password: 'Dms@2026',
  fixed: [
    { username: 'admin', name: 'Quản trị viên', role: 'admin' },
  ],
};
