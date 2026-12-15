/* ============================================================
   DMS.geo — lấy vị trí GPS của điện thoại
   locate(): theo dõi vị trí đến khi sai số đạt yêu cầu hoặc hết giờ,
   trả về lần đo tốt nhất { lat, lng, acc, at }.
   ============================================================ */
window.DMS = window.DMS || {};

DMS.geo = (function () {
  'use strict';

  const ERRORS = {
    1: 'Bạn chưa cho phép ứng dụng dùng vị trí. Hãy bật quyền Vị trí cho trình duyệt rồi thử lại.',
    2: 'Không xác định được vị trí. Hãy bật GPS và ra chỗ thoáng.',
    3: 'Lấy vị trí quá lâu. Hãy thử lại.',
  };

  /**
   * @param {object} o
   * @param {number} o.accuracy  sai số mong muốn (m); đạt là trả về ngay
   * @param {number} o.timeout   thời gian chờ tối đa (ms)
   * @param {function} o.onProgress gọi với lần đo tốt nhất hiện tại
   */
  function locate({ accuracy = 30, timeout = 20000, onProgress } = {}) {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        reject(new Error('Thiết bị không hỗ trợ định vị GPS.'));
        return;
      }
      let best = null;
      let done = false;
      const finish = (fn) => {
        if (done) return;
        done = true;
        navigator.geolocation.clearWatch(watch);
        clearTimeout(timer);
        fn();
      };
      const watch = navigator.geolocation.watchPosition((pos) => {
        const p = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          acc: Math.round(pos.coords.accuracy),
          at: new Date().toISOString(),
        };
        if (!best || p.acc <= best.acc) best = p;
        if (onProgress) onProgress(best);
        if (best.acc <= accuracy) finish(() => resolve(best));
      }, (err) => {
        if (best) finish(() => resolve(best));
        else finish(() => reject(new Error(ERRORS[err.code] || 'Không lấy được vị trí.')));
      }, { enableHighAccuracy: true, maximumAge: 0, timeout });
      const timer = setTimeout(() => {
        if (best) finish(() => resolve(best));
        else finish(() => reject(new Error(ERRORS[3])));
      }, timeout);
    });
  }

  /** Khoảng cách (m) giữa 2 điểm {lat,lng}. */
  function meters(a, b) {
    const R = 6371000;
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(h)));
  }

  function fmtDistance(m) {
    if (m == null) return '';
    return m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} km`;
  }

  return { locate, meters, fmtDistance };
})();
