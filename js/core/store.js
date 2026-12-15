/* ============================================================
   DMS.store — lưu dữ liệu cục bộ (localStorage)
   Mỗi chức năng tự khai báo collection của mình khi được làm.
   ============================================================ */
window.DMS = window.DMS || {};

DMS.store = (function () {
  'use strict';

  const PREFIX = 'dms:';

  function get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function set(key, value) {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  }

  function remove(key) {
    localStorage.removeItem(PREFIX + key);
  }

  return { get, set, remove };
})();
