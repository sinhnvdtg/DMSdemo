/* ============================================================
   DMS.session — đăng nhập, người dùng hiện tại, phạm vi dữ liệu
   TẠM THỜI (chạy local): tài khoản thử trong data/test-accounts.js,
   kiểm tra mật khẩu ngay trên trình duyệt. Khi có server sẽ thay bằng
   đăng nhập ở máy chủ; các module chỉ dùng user()/can()/inScope*().

   Phạm vi dữ liệu theo vai trò:
   - admin: toàn bộ
   - gdkv:  một khu vực (areaCode), tên đăng nhập gdkv<số khu vực>
   - nvkd:  khách hàng, lịch, lượt thăm của chính mình (repCode)
   ============================================================ */
window.DMS = window.DMS || {};

DMS.session = (function () {
  'use strict';

  const KEY = 'session';

  const ROLES = {
    admin: { label: 'Quản trị hệ thống' },
    gdkv:  { label: 'Giám đốc khu vực' },
    nvkd:  { label: 'Nhân viên kinh doanh' },
  };

  const GDKV_NAMES = ['Nguyễn Văn An', 'Trần Minh Bảo', 'Lê Thu Cúc', 'Phạm Quốc Dũng', 'Hoàng Thị Hạnh', 'Võ Đức Khang',
    'Đặng Thị Liên', 'Bùi Văn Lộc', 'Đỗ Thị Mai', 'Ngô Văn Nam', 'Dương Thị Oanh', 'Lý Văn Phát',
    'Trịnh Thị Quỳnh', 'Hồ Văn Sang', 'Phan Thị Thảo', 'Vũ Văn Trung', 'Châu Thị Vân', 'La Văn Xuân'];

  let ACCOUNTS = null;
  let CURRENT = undefined;

  function seed() { return window.DMS_TEST_ACCOUNTS || { password: '', fixed: [] }; }
  function raw() { return window.DMS_DATA && window.DMS_DATA.customers; }

  /** Hậu tố tên đăng nhập theo khu vực: "Khu vực 20" → "20", "Nội Bộ" → "noibo". */
  function areaSuffix(a) {
    const m = /(\d+)\s*$/.exec(a.name);
    if (m) return m[1];
    return a.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^a-z0-9]/gi, '').toLowerCase();
  }

  /** Danh sách tài khoản thử: cố định + GĐKV mỗi khu vực + NVKD mỗi mã NVKD. */
  function accounts() {
    if (ACCOUNTS) return ACCOUNTS;
    const D = raw();
    const list = seed().fixed.map((a) => ({ ...a }));
    if (D) {
      const areas = D.areas.map((a) => ({ ...a, suffix: areaSuffix(a) }))
        .sort((x, y) => x.name.localeCompare(y.name, 'vi', { numeric: true }));
      areas.forEach((a, i) => list.push({
        username: `gdkv${a.suffix}`, name: GDKV_NAMES[i % GDKV_NAMES.length], role: 'gdkv', areaCode: a.code,
      }));
      D.reps.forEach((r) => list.push({ username: String(r.code), name: r.name, role: 'nvkd', repCode: String(r.code) }));
    }
    ACCOUNTS = list;
    return list;
  }

  /** Gắn chỉ số miền/khu vực/NVKD và mô tả phạm vi cho tài khoản. */
  function resolve(a) {
    const D = raw();
    const u = { ...a, scope: { region: -1, area: -1, rep: -1, repCode: '' }, scopeLabel: 'Toàn công ty' };
    if (!D) return u;
    if (a.role === 'gdkv') {
      u.scope.area = D.areas.findIndex((x) => x.code === a.areaCode);
      if (u.scope.area >= 0) {
        u.scope.region = D.areas[u.scope.area].region;
        u.scopeLabel = D.areas[u.scope.area].name;
      }
    } else if (a.role === 'nvkd') {
      u.scope.rep = D.reps.findIndex((r) => String(r.code) === a.repCode);
      u.scope.repCode = a.repCode;
      u.scopeLabel = `Mã NVKD ${a.repCode}`;
    }
    return u;
  }

  function find(username) {
    const key = String(username || '').trim().toLowerCase();
    return accounts().find((a) => a.username.toLowerCase() === key) || null;
  }

  function user() {
    if (CURRENT !== undefined) return CURRENT;
    const s = DMS.store.get(KEY, null);
    const a = s && find(s.username);
    CURRENT = a ? resolve(a) : null;
    return CURRENT;
  }

  /** Trả về người dùng, hoặc chuỗi lỗi. */
  function login(username, password) {
    const a = find(username);
    if (!a || !password || password !== seed().password) return 'Tên đăng nhập hoặc mật khẩu không đúng.';
    DMS.store.set(KEY, { username: a.username, at: new Date().toISOString() });
    CURRENT = undefined;
    const u = user();
    if (DMS.audit) DMS.audit.log('auth.login', { username: u.username, role: u.role });
    return u;
  }

  function logout() {
    const u = user();
    if (u && DMS.audit) DMS.audit.log('auth.logout', { username: u.username });
    DMS.store.remove(KEY);
    CURRENT = undefined;
  }

  function can(roles) {
    const u = user();
    return !!u && (!roles || roles.includes(u.role));
  }

  // ── Phạm vi dữ liệu ─────────────────────────────────────────
  function inScopeCustomer(c) {
    const u = user();
    if (!u || !c) return false;
    const s = u.scope;
    if (u.role === 'gdkv') return c.area === s.area;
    if (u.role === 'nvkd') return c.rep === s.rep;
    return true;
  }

  /** Lượt thăm: NVKD chỉ thấy lượt của mình; quản lý thấy theo khách hàng trong phạm vi. */
  function inScopeVisit(v, customer) {
    const u = user();
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (u.role === 'nvkd') return v.rep === u.scope.repCode;
    return inScopeCustomer(customer);
  }

  /** Mã NVKD có thuộc phạm vi không (dùng cho danh sách NVKD, lịch). */
  function inScopeRep(repIdx) {
    const u = user();
    if (!u) return false;
    if (u.role === 'nvkd') return repIdx === u.scope.rep;
    return true; // GĐKV: lọc theo khách hàng trong phạm vi
  }

  return { ROLES, accounts, user, login, logout, can, inScopeCustomer, inScopeVisit, inScopeRep };
})();
