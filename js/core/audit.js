/* ============================================================
   DMS.audit — nhật ký thao tác (ai, lúc nào, làm gì)
   Lưu cục bộ, tối đa 5.000 dòng gần nhất. Khi có máy chủ sẽ gửi lên.
   ============================================================ */
window.DMS = window.DMS || {};

DMS.audit = (function () {
  'use strict';

  const KEY = 'audit-log';

  function log(action, detail = {}) {
    const entries = DMS.store.get(KEY, []);
    const user = DMS.session.user();
    entries.push({ at: new Date().toISOString(), by: user ? user.name : '', username: user ? user.username : '', role: user ? user.role : '', action, ...detail });
    DMS.store.set(KEY, entries.slice(-5000));
  }

  function list() { return DMS.store.get(KEY, []); }

  return { log, list };
})();
