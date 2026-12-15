/* ============================================================
   DMS.visits — lượt thăm viếng + tọa độ khách hàng do NVKD định vị lại
   Lưu cục bộ (localStorage); ảnh nằm ở DMS.photos (IndexedDB).

   Lượt thăm:
   { id, rep, customerId, date, planned, status: 'open'|'done',
     checkIn:  { at, lat, lng, acc, dist, photo, relocated },
     tasks:    { [taskId]: { photos:[], before:[], after:[], done, text } },
     intel:    { [typeId]: { photos:[], note } },
     proposals:[ { id, typeId, note, photos:[], at } ],
     checkOut: { at, lat, lng, acc, dist } | { at, auto: true } khi hệ thống tự đóng,
     minutes (null khi tự đóng), autoClosed, flags:[ { code, text, level } ] }
   ============================================================ */
window.DMS = window.DMS || {};

DMS.visits = (function () {
  'use strict';

  const KEY = 'visits';
  const GEO_KEY = 'geo-overrides'; // { [customerId]: { lat, lng, acc, at, by, rep } }
  const GEO_LOG = 'geo-log';       // mọi lần định vị lại (để xuất cho SAP)
  const REP_KEY = 'acting-rep';    // TẠM: NVKD đang thao tác, đến khi có đăng nhập

  const pad = (x) => String(x).padStart(2, '0');
  const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function all() { return DMS.store.get(KEY, []); }
  function get(id) { return all().find((v) => v.id === id) || null; }

  function save(visit) {
    const list = all();
    const i = list.findIndex((v) => v.id === visit.id);
    if (i >= 0) list[i] = visit; else list.push(visit);
    DMS.store.set(KEY, list);
    return visit;
  }

  function forRepDate(repCode, date = dateKey()) {
    return all().filter((v) => v.rep === repCode && v.date === date);
  }

  function forCustomer(customerId) {
    return all().filter((v) => v.customerId === customerId);
  }

  function newId() {
    return `v-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  // ── Tự đóng lượt thăm quên check-out (cuối ngày) ───────────
  /** Giờ chốt của một lượt thăm: giờ chốt trong Cài đặt của ngày thăm;
   *  check-in sau giờ chốt thì chốt lúc 23:59:59 cùng ngày. */
  function cutoffOf(v) {
    const [h, m] = String(DMS.catalog.get().settings.autoCloseTime || '23:59').split(':').map(Number);
    const [y, mo, d] = v.date.split('-').map(Number);
    let cut = new Date(y, mo - 1, d, h || 0, m || 0, 0, 0);
    if (new Date(v.checkIn.at) >= cut) cut = new Date(y, mo - 1, d, 23, 59, 59, 999);
    return cut;
  }

  /**
   * Đóng các lượt thăm còn mở đã qua giờ chốt cuối ngày; gắn cảnh báo đỏ
   * "Quên check-out" để quản lý duyệt. Chạy khi mở app và mỗi phút.
   * (Khi có server sẽ chạy bằng tác vụ hẹn giờ ở máy chủ.)
   * @returns số lượt vừa đóng
   */
  function closeStale(now = new Date()) {
    const list = all();
    const s = DMS.catalog.get().settings;
    let closed = 0;
    list.forEach((v) => {
      if (v.status !== 'open' || !v.checkIn) return;
      const cut = cutoffOf(v);
      if (now < cut) return;
      const hhmm = `${pad(cut.getHours())}:${pad(cut.getMinutes())}`;
      const day = `${pad(cut.getDate())}/${pad(cut.getMonth() + 1)}`;
      v.status = 'done';
      v.autoClosed = true;
      v.checkOut = { at: cut.toISOString(), lat: null, lng: null, acc: null, dist: null, auto: true };
      v.minutes = null;
      const flags = [{ code: 'forgot-checkout', level: 'err', text: `Quên check-out (hệ thống tự đóng lúc ${hhmm} ${day})` }];
      if (v.checkIn.far) {
        flags.push({ code: 'checkin-far', level: 'warn', text: v.checkIn.dist == null
          ? 'Check-in khi khách chưa có tọa độ'
          : `Check-in cách tọa độ khách ${DMS.geo.fmtDistance(v.checkIn.dist)} (quá ${s.relocateMeters} m)` });
      }
      if (v.checkIn.relocated) flags.push({ code: 'relocated', level: 'info', text: 'Định vị lại tọa độ' });
      if (!v.planned) flags.push({ code: 'unplanned', level: 'info', text: 'Ngoài kế hoạch' });
      if (v.checkIn.acc > s.weakAccuracy) flags.push({ code: 'gps-weak', level: 'warn', text: `GPS sai số lớn khi check-in (${v.checkIn.acc} m)` });
      v.flags = flags;
      closed += 1;
      DMS.audit.log('visit.autoclose', { visitId: v.id, rep: v.rep, customerId: v.customerId, cutoff: v.checkOut.at });
    });
    if (closed) DMS.store.set(KEY, list);
    return closed;
  }

  /** Thời gian ở điểm bán để hiển thị. */
  function durationText(v) {
    if (v.autoClosed) return 'Quên check-out';
    return v.minutes == null ? '—' : `${v.minutes.toLocaleString('vi-VN')} phút`;
  }

  // ── NVKD đang thao tác (tạm thời) ──────────────────────────
  /** NVKD đang thao tác: NVKD đăng nhập là chính họ; Admin chọn để thử. */
  function actingRep() {
    const u = DMS.session.user();
    if (u && u.role === 'nvkd') return u.scope.repCode;
    return DMS.store.get(REP_KEY, '');
  }
  function setActingRep(code) { DMS.store.set(REP_KEY, code); }

  // ── Tọa độ định vị lại ──────────────────────────────────────
  function overrides() { return DMS.store.get(GEO_KEY, {}); }
  function geoLog() { return DMS.store.get(GEO_LOG, []); }

  /** Áp tọa độ NVKD đã định vị lên dữ liệu khách hàng (gọi khi nạp dữ liệu). */
  function applyOverrides(rows, index) {
    const o = overrides();
    Object.entries(o).forEach(([id, g]) => {
      const c = index.get(id);
      if (!c) return;
      if (!c.orig) c.orig = { lat: c.lat, lng: c.lng, geo: c.geo };
      c.lat = g.lat; c.lng = g.lng; c.geo = 0; c.gps = g;
    });
  }

  /**
   * Lưu tọa độ mới cho khách hàng; ghi nhật ký + danh sách gửi SAP.
   * @returns bản ghi nhật ký (để soạn mail)
   */
  function relocate(customer, pos, { visitId, photo, rep, reason }) {
    const user = DMS.session.user();
    const old = customer.lat != null ? { lat: customer.lat, lng: customer.lng } : null;
    const entry = {
      id: `g-${Date.now().toString(36)}`,
      customerId: customer.id,
      customerName: customer.name,
      old,
      lat: +pos.lat.toFixed(6),
      lng: +pos.lng.toFixed(6),
      acc: pos.acc,
      dist: old ? DMS.geo.meters(old, pos) : null,
      reason,
      at: new Date().toISOString(),
      by: user.name,
      rep,
      visitId,
      photo,
      mailedAt: null,
      sapDoneAt: null,
    };
    const o = overrides();
    o[customer.id] = { lat: entry.lat, lng: entry.lng, acc: entry.acc, at: entry.at, by: entry.by, rep };
    DMS.store.set(GEO_KEY, o);
    const log = geoLog();
    log.push(entry);
    DMS.store.set(GEO_LOG, log);

    if (!customer.orig) customer.orig = { lat: customer.lat, lng: customer.lng, geo: customer.geo };
    customer.lat = entry.lat; customer.lng = entry.lng; customer.geo = 0; customer.gps = o[customer.id];

    DMS.audit.log('customer.relocate', {
      customerId: customer.id, old, lat: entry.lat, lng: entry.lng, acc: entry.acc, dist: entry.dist, visitId,
    });
    return entry;
  }

  function updateGeoLog(id, patch) {
    const log = geoLog();
    const e = log.find((x) => x.id === id);
    if (!e) return null;
    Object.assign(e, patch);
    DMS.store.set(GEO_LOG, log);
    return e;
  }

  /** Thư soạn sẵn gửi bộ phận master data SAP. */
  function sapMailto(entry, customer, to) {
    const fmt = (p) => (p ? `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}` : '(chưa có)');
    const subject = `[DMS] Cập nhật tọa độ KH ${entry.customerId}`;
    const body = [
      'Kính gửi bộ phận Master data,',
      '',
      'Đề nghị cập nhật tọa độ khách hàng trên SAP theo vị trí NVKD định vị tại điểm bán:',
      '',
      `Mã khách hàng: ${entry.customerId}`,
      `Tên khách hàng: ${entry.customerName}`,
      `Địa chỉ: ${customer ? customer.address : ''}`,
      `Tọa độ cũ: ${fmt(entry.old)}`,
      `Tọa độ mới: ${fmt(entry)}`,
      `Độ lệch: ${entry.dist != null ? DMS.geo.fmtDistance(entry.dist) : 'khách chưa có tọa độ'}`,
      `Sai số GPS: ${entry.acc} m`,
      `Thời gian: ${new Date(entry.at).toLocaleString('vi-VN')}`,
      `Người định vị: ${entry.by}${entry.rep ? ` (mã NV ${entry.rep})` : ''}`,
      `Xem bản đồ: https://www.openstreetmap.org/?mlat=${entry.lat}&mlon=${entry.lng}#map=18/${entry.lat}/${entry.lng}`,
      '',
      'Gửi từ Hệ thống DMS.',
    ].join('\n');
    return `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  return {
    all, get, save, forRepDate, forCustomer, newId, dateKey,
    actingRep, setActingRep, closeStale, cutoffOf, durationText,
    overrides, geoLog, applyOverrides, relocate, updateGeoLog, sapMailto,
  };
})();
