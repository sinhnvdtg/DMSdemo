/* ============================================================
   Bản đồ khách hàng — dùng trong tab "Bản đồ" của Khách hàng
   Khởi tạo bản đồ nền: DMS.maps (js/core/map.js)
   ============================================================ */
window.DMS = window.DMS || {};

DMS.customerMap = (function () {
  'use strict';

  const { ui } = DMS;

  const CLUSTER_MAX_ZOOM = 14;
  const INK = '#222529';

  let map = null;
  let pending = null;    // dữ liệu chờ đến khi bản đồ sẵn sàng
  let ctx = null;        // { DATA, onOpen }

  /** Gắn bản đồ vào container (gọi mỗi lần tab Bản đồ được vẽ lại). */
  async function mount(container, context) {
    ctx = context;
    if (map) { map.remove(); map = null; }
    const created = await DMS.maps.create(container);
    if (!created) return;
    if (map) map.remove(); // mount khác đã chạy trong lúc chờ
    map = created;
    addLayers();
    if (pending) { setData(pending.list, pending.fit); pending = null; }
  }

  function addLayers() {
    map.addSource('customers', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      cluster: true,
      clusterMaxZoom: CLUSTER_MAX_ZOOM,
      clusterRadius: 48,
    });

    // Cụm: vòng tròn tối, số lượng trắng
    map.addLayer({
      id: 'clusters', type: 'circle', source: 'customers', filter: ['has', 'point_count'],
      paint: {
        'circle-color': INK,
        'circle-opacity': 0.85,
        'circle-radius': ['step', ['get', 'point_count'], 14, 20, 18, 100, 24, 500, 30],
        'circle-stroke-width': 3,
        'circle-stroke-color': '#FFFFFF',
      },
    });
    map.addLayer({
      id: 'cluster-count', type: 'symbol', source: 'customers', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13 },
      paint: { 'text-color': '#FFFFFF' },
    });

    // Điểm đơn — phân biệt bằng HÌNH DẠNG (BRAND.md 3.4): Đại lý = chấm đặc, Showroom = vòng rỗng
    map.addLayer({
      id: 'pt-dealer', type: 'circle', source: 'customers',
      filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'ch'], 0]],
      paint: { 'circle-color': INK, 'circle-radius': 7, 'circle-stroke-width': 2, 'circle-stroke-color': '#FFFFFF' },
    });
    map.addLayer({
      id: 'pt-showroom', type: 'circle', source: 'customers',
      filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'ch'], 1]],
      paint: { 'circle-color': '#FFFFFF', 'circle-radius': 7, 'circle-stroke-width': 3, 'circle-stroke-color': INK },
    });

    map.on('click', 'clusters', onClusterClick);
    ['pt-dealer', 'pt-showroom'].forEach((layer) => {
      map.on('click', layer, (e) => showPopup(e.features[0].geometry.coordinates, [e.features[0].properties.id]));
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
    });
    map.on('mouseenter', 'clusters', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'clusters', () => { map.getCanvas().style.cursor = ''; });
  }

  async function onClusterClick(e) {
    const feature = map.queryRenderedFeatures(e.point, { layers: ['clusters'] })[0];
    const source = map.getSource('customers');
    const clusterId = feature.properties.cluster_id;
    const zoom = await source.getClusterExpansionZoom(clusterId);
    // Nhiều KH trùng tọa độ (cùng tâm phường/quận) không tách được: liệt kê
    if (zoom > CLUSTER_MAX_ZOOM || map.getZoom() >= CLUSTER_MAX_ZOOM) {
      const leaves = await source.getClusterLeaves(clusterId, 200, 0);
      showPopup(feature.geometry.coordinates, leaves.map((l) => l.properties.id), feature.properties.point_count);
    } else {
      map.easeTo({ center: feature.geometry.coordinates, zoom });
    }
  }

  function showPopup(lngLat, ids, total = ids.length) {
    const { DATA } = ctx;
    const byId = ctx.index;
    const items = ids.map((id) => byId.get(id)).filter(Boolean);
    let html;
    if (items.length === 1) {
      const c = items[0];
      html = `
        <div class="map-pop">
          <div class="label">Mã KH ${ui.esc(c.id)} · ${ui.esc(DATA.channels[c.channel])}</div>
          <div class="strong">${ui.esc(c.name)}</div>
          <div class="cell-sub">${ui.esc(c.address)}</div>
          <div class="cell-sub">NVKD: ${ui.esc(c.rep >= 0 ? DATA.reps[c.rep].name : '[Chưa gán]')}${c.route >= 0 ? ' · ' + ui.esc(DATA.routes[c.route].name) : ''}</div>
          ${precisionBadge(c)}
          <button class="btn btn-sm" data-open="${ui.esc(c.id)}">Xem chi tiết</button>
        </div>`;
    } else {
      html = `
        <div class="map-pop">
          <div class="strong">${total.toLocaleString('vi-VN')} khách hàng tại vị trí này</div>
          <div class="cell-sub">Cùng tọa độ gần đúng. Bấm tên để xem chi tiết.</div>
          <div class="map-pop-list">
            ${items.map((c) => `<button class="map-pop-item" data-open="${ui.esc(c.id)}">
              <span>${ui.esc(c.name)}</span><span class="cell-sub">${ui.esc(DATA.channels[c.channel])}</span></button>`).join('')}
          </div>
          ${total > items.length ? `<div class="cell-sub">… và ${total - items.length} khách hàng khác</div>` : ''}
        </div>`;
    }
    const popup = new maplibregl.Popup({ maxWidth: '320px', offset: 10 }).setLngLat(lngLat).setHTML(html).addTo(map);
    popup.getElement().addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-open]');
      if (btn) ctx.onOpen(btn.dataset.open);
    });
  }

  function precisionBadge(c) {
    if (c.gps) return ui.badge('GPS tại điểm bán', 'ok');
    if (c.geo < 0) return '';
    const kind = c.geo <= 1 ? 'info' : 'warn';
    return ui.badge(`Vị trí gần đúng: ${ctx.DATA.geoLevels[c.geo].toLowerCase()}`, kind);
  }

  /** Cập nhật điểm theo danh sách đã lọc. */
  function setData(list, fit = true) {
    if (!map || !map.getSource('customers')) { pending = { list, fit }; return; }
    const features = [];
    const bounds = new maplibregl.LngLatBounds();
    list.forEach((c) => {
      if (c.lat == null) return;
      features.push({
        type: 'Feature',
        properties: { id: c.id, ch: c.channel },
        geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
      });
      bounds.extend([c.lng, c.lat]);
    });
    map.getSource('customers').setData({ type: 'FeatureCollection', features });
    if (fit && features.length) {
      map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 600 });
    }
  }

  function update(list, context) {
    ctx = context;
    setData(list, true);
  }

  function destroy() {
    if (map) { map.remove(); map = null; }
  }

  return { mount, update, destroy };
})();
