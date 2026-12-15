/* ============================================================
   DMS.catalog — danh mục do Admin cập nhật
   - tasks:     công việc tại điểm bán (checklist)
   - intel:     loại thông tin thị trường (chỉ ảnh + ghi chú)
   - proposals: loại đề xuất của khách hàng
   - settings:  ngưỡng kiểm tra (bán kính, sai số GPS, thời gian…)
   ============================================================ */
window.DMS = window.DMS || {};

DMS.catalog = (function () {
  'use strict';

  const KEY = 'catalog';

  const TASK_TYPES = {
    photo:        { label: 'Chụp ảnh', icon: 'camera' },
    before_after: { label: 'Ảnh trước / sau', icon: 'columns-2' },
    confirm:      { label: 'Xác nhận đã làm', icon: 'circle-check' },
    text:         { label: 'Ghi chú', icon: 'notebook-pen' },
  };

  const FREQS = {
    visit: 'Mỗi lần thăm',
    week:  'Mỗi tuần 1 lần',
    month: 'Mỗi tháng 1 lần',
  };

  const CHANNELS = ['Đại lý', 'Showroom'];

  const DEFAULTS = {
    tasks: [
      { id: 't-clean', name: 'Vệ sinh sản phẩm', type: 'before_after', minPhotos: 1, required: true, channels: CHANNELS, freq: 'visit', active: true },
      { id: 't-label', name: 'Thay tem sản phẩm', type: 'before_after', minPhotos: 1, required: false, channels: CHANNELS, freq: 'month', active: true },
      { id: 't-product', name: 'Hình sản phẩm trưng bày', type: 'photo', minPhotos: 2, required: true, channels: CHANNELS, freq: 'visit', active: true },
      { id: 't-sign', name: 'Hình bảng hiệu', type: 'photo', minPhotos: 1, required: true, channels: CHANNELS, freq: 'month', active: true },
    ],
    intel: [
      { id: 'i-policy', name: 'Chính sách kinh doanh', active: true },
      { id: 'i-price', name: 'Chính sách giá', active: true },
      { id: 'i-product', name: 'Hình ảnh sản phẩm', active: true },
    ],
    proposals: [
      { id: 'p-delivery', name: 'Giao hàng', active: true },
      { id: 'p-display', name: 'Trưng bày, bảng hiệu', active: true },
      { id: 'p-debt', name: 'Công nợ, thanh toán', active: true },
      { id: 'p-product', name: 'Sản phẩm, mẫu mới', active: true },
      { id: 'p-other', name: 'Khác', active: true },
    ],
    settings: {
      relocateMeters: 300,     // check-in lệch quá mức này → cảnh báo / bắt định vị lại
      tasksRequired: false,    // true: phải làm xong việc "Bắt buộc" mới check-out; false: mọi việc tùy chọn (đang tắt để chạy thử)
      relocateRequired: false, // true: lệch quá mức thì BẮT BUỘC định vị lại; false: chỉ cảnh báo (đang tắt để chạy thử)
      relocateAccuracy: 50,    // sai số GPS tối đa khi định vị lại
      weakAccuracy: 100,       // sai số GPS lớn hơn → gắn cờ
      minMinutes: 5,           // thời gian tối thiểu ở điểm bán
      maxSpeedKmh: 80,         // tốc độ di chuyển giữa 2 điểm bán vượt mức → gắn cờ
      autoCloseTime: '23:59',  // giờ chốt cuối ngày: lượt thăm chưa check-out được hệ thống tự đóng
      proposalDays: 3,         // số ngày xử lý đề xuất của khách trước khi báo trễ hạn
      sapEmail: '',            // người nhận mail cập nhật tọa độ (master data SAP)
    },
  };

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function get() {
    const saved = DMS.store.get(KEY, null);
    if (!saved) return clone(DEFAULTS);
    return {
      tasks: saved.tasks || clone(DEFAULTS.tasks),
      intel: saved.intel || clone(DEFAULTS.intel),
      proposals: saved.proposals || clone(DEFAULTS.proposals),
      settings: { ...DEFAULTS.settings, ...(saved.settings || {}) },
    };
  }

  function save(catalog, what) {
    DMS.store.set(KEY, catalog);
    DMS.audit.log('catalog.update', { part: what });
  }

  function newId(prefix) {
    return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  }

  return { get, save, newId, TASK_TYPES, FREQS, CHANNELS, DEFAULTS };
})();
