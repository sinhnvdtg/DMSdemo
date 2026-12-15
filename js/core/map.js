/* ============================================================
   DMS.maps — khởi tạo bản đồ dùng chung
   Thư viện : MapLibre GL JS (giấy phép BSD-3, miễn phí)
   Nền bản đồ: OpenFreeMap (miễn phí, không cần khóa API, không giới hạn,
              mã nguồn mở, có thể tự host lại) — dữ liệu © OpenStreetMap
              contributors (ODbL). Ghi công hiển thị ở góc bản đồ.
   Thư viện chỉ được tải khi có màn hình cần bản đồ.
   ============================================================ */
window.DMS = window.DMS || {};

DMS.maps = (function () {
  'use strict';

  const { ui } = DMS;

  const LIB_JS = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js';
  const LIB_CSS = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css';
  const STYLE = 'https://tiles.openfreemap.org/styles/positron';
  const VN_BOUNDS = [[102.1, 8.2], [114.6, 23.4]]; // gồm Hoàng Sa, Trường Sa

  // Nhãn chủ quyền hiển thị trên bản đồ nền
  const SOVEREIGNTY = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name: 'Quần đảo Hoàng Sa\n(Việt Nam)' }, geometry: { type: 'Point', coordinates: [111.9, 16.5] } },
      { type: 'Feature', properties: { name: 'Quần đảo Trường Sa\n(Việt Nam)' }, geometry: { type: 'Point', coordinates: [114.2, 9.9] } },
    ],
  };

  let libPromise = null;

  function loadLib() {
    if (window.maplibregl) return Promise.resolve();
    if (libPromise) return libPromise;
    libPromise = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = LIB_CSS;
      document.head.appendChild(css);
      const js = document.createElement('script');
      js.src = LIB_JS;
      js.onload = resolve;
      js.onerror = () => { libPromise = null; reject(new Error('Không tải được thư viện bản đồ')); };
      document.head.appendChild(js);
    });
    return libPromise;
  }

  /**
   * Tạo bản đồ trong container. Trả về map đã nạp xong style, hoặc null nếu lỗi
   * (khi đó container hiện thông báo lỗi).
   */
  async function create(container) {
    container.innerHTML = `<div class="map-loading">${ui.icon('loader')}<span>Đang tải bản đồ…</span></div>`;
    ui.refreshIcons();
    try {
      await loadLib();
    } catch (err) {
      container.innerHTML = `<div class="note err">${ui.esc(err.message)}. Kiểm tra kết nối mạng.</div>`;
      return null;
    }
    container.innerHTML = '';

    const map = new maplibregl.Map({
      container,
      style: STYLE,
      bounds: VN_BOUNDS,
      fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: true },
      cooperativeGestures: window.matchMedia('(max-width: 767px)').matches,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.FullscreenControl(), 'top-right');

    await new Promise((resolve) => map.on('load', resolve));
    map.resize();

    map.addSource('sovereignty', { type: 'geojson', data: SOVEREIGNTY });
    map.addLayer({
      id: 'sovereignty', type: 'symbol', source: 'sovereignty',
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Italic'], 'text-size': 12, 'text-allow-overlap': true },
      paint: { 'text-color': '#5F656D', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.5 },
    });
    return map;
  }

  /** Khoảng cách 2 điểm [lng, lat] theo km. */
  function km(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b[1] - a[1]) * rad;
    const dLng = (b[0] - a[0]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
  }

  return { create, km, VN_BOUNDS };
})();
