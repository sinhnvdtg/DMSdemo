/* ============================================================
   Chức năng: Tuyến (#/tuyen)
   Lọc Miền → Khu vực → NVKD, hiện các tuyến của NVKD trên bản đồ.
   Các điểm khách hàng trong mỗi tuyến được nối theo thứ tự đi gợi ý
   (láng giềng gần nhất + cải thiện 2-opt, theo tọa độ gần đúng).
   Dữ liệu: DMS.customerData (data/customers.js)
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const n = (x) => x.toLocaleString('vi-VN');

  // Mỗi tuyến: màu + kiểu nét riêng (không chỉ dựa vào màu — BRAND.md 3.4).
  // Không dùng đỏ thương hiệu (dành cho nút chính).
  const STYLES = [
    { color: '#1B4FA3', dash: null,             label: 'nét liền' },
    { color: '#14632D', dash: [2.5, 1.5],       label: 'nét gạch' },
    { color: '#7A4B00', dash: [0.6, 1.6],       label: 'nét chấm' },
    { color: '#6B3FA0', dash: [3, 1.2, 0.6, 1.2], label: 'gạch chấm' },
    { color: '#0E7490', dash: [1.2, 1.2],       label: 'gạch ngắn' },
  ];
  const style = (no) => STYLES[(no - 1) % STYLES.length];

  const state = { region: '', area: '', rep: '', selected: null, hidden: new Set() };
  let DATA = null;
  let map = null;
  let view = null; // { routes: [...] } của NVKD đang chọn

  // ── Dữ liệu & bộ lọc cha → con ──────────────────────────────
  function routed() {
    return DATA.rows.filter((c) => c.route >= 0 && c.active);
  }

  function counts(key) {
    const out = {};
    routed().forEach((c) => {
      if (key !== 'region' && state.region !== '' && String(c.region) !== state.region) return;
      if (key === 'rep' && state.area !== '' && String(c.area) !== state.area) return;
      const v = String(c[key]);
      out[v] = out[v] || { kh: 0, routes: new Set() };
      out[v].kh += 1;
      out[v].routes.add(c.route);
    });
    return out;
  }

  function select(key, label, allLabel, list) {
    const cnt = counts(key);
    const values = Object.keys(cnt)
      .map((v) => ({ v, name: list[v].name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
    const total = Object.values(cnt).reduce((a, b) => a + b.kh, 0);
    const opts = values.map(({ v, name }) => {
      const extra = key === 'rep' ? `${cnt[v].routes.size} tuyến · ${n(cnt[v].kh)} KH` : `${n(cnt[v].kh)} KH`;
      return `<option value="${v}" ${v === state[key] ? 'selected' : ''}>${ui.esc(name)} (${extra})</option>`;
    }).join('');
    return `
      <label class="field">
        <span class="field-label">${label}</span>
        <select class="input" data-filter="${key}">
          <option value="">${allLabel} (${n(total)} KH)</option>${opts}
        </select>
      </label>`;
  }

  function renderFilters(root) {
    root.querySelector('#rt-filters').innerHTML = `
      ${select('region', 'Miền', 'Tất cả miền', DATA.regions)}
      ${select('area', 'Khu vực', 'Tất cả khu vực', DATA.areas)}
      ${select('rep', 'Nhân viên kinh doanh', 'Chọn NVKD', DATA.reps)}`;
  }

  // ── Thứ tự đi trong tuyến ───────────────────────────────────
  const pt = (c) => [c.lng, c.lat];
  const km = (a, b) => DMS.maps.km(pt(a), pt(b));

  /** Láng giềng gần nhất bắt đầu từ điểm xa tâm nhất, rồi 2-opt. */
  function orderStops(stops) {
    if (stops.length < 3) return stops.slice();
    const cx = stops.reduce((s, c) => s + c.lng, 0) / stops.length;
    const cy = stops.reduce((s, c) => s + c.lat, 0) / stops.length;
    const centre = { lng: cx, lat: cy };
    let start = stops.reduce((best, c) => (km(c, centre) > km(best, centre) ? c : best), stops[0]);

    const left = new Set(stops);
    const path = [start];
    left.delete(start);
    while (left.size) {
      const last = path[path.length - 1];
      let next = null;
      let best = Infinity;
      left.forEach((c) => {
        const d = km(last, c);
        if (d < best || (d === best && c.id < next.id)) { best = d; next = c; }
      });
      path.push(next);
      left.delete(next);
    }

    // 2-opt: đảo đoạn nếu làm tổng quãng đường ngắn hơn
    let improved = true;
    for (let pass = 0; improved && pass < 20; pass++) {
      improved = false;
      for (let i = 0; i < path.length - 2; i++) {
        for (let j = i + 2; j < path.length - 1; j++) {
          const before = km(path[i], path[i + 1]) + km(path[j], path[j + 1]);
          const after = km(path[i], path[j]) + km(path[i + 1], path[j + 1]);
          if (after + 1e-9 < before) {
            path.splice(i + 1, j - i, ...path.slice(i + 1, j + 1).reverse());
            improved = true;
          }
        }
      }
    }
    return path;
  }

  function buildView() {
    if (state.rep === '') return null;
    const byRoute = new Map();
    routed().forEach((c) => {
      if (String(c.rep) !== state.rep) return;
      if (!byRoute.has(c.route)) byRoute.set(c.route, []);
      byRoute.get(c.route).push(c);
    });
    const routes = [...byRoute.entries()].map(([idx, members]) => {
      const meta = DATA.routes[idx];
      const located = members.filter((c) => c.lat != null);
      const ordered = orderStops(located);
      let length = 0;
      for (let i = 1; i < ordered.length; i++) length += km(ordered[i - 1], ordered[i]);
      return {
        idx, no: meta.no, name: meta.name, code: meta.code,
        stops: ordered,
        missing: members.filter((c) => c.lat == null),
        total: members.length,
        length,
      };
    }).sort((a, b) => a.no - b.no);
    return { routes };
  }

  // ── Danh sách tuyến ─────────────────────────────────────────
  function swatch(no) {
    const s = style(no);
    const dash = s.dash ? `stroke-dasharray="${s.dash.map((d) => d * 4).join(' ')}"` : '';
    return `<svg class="rt-swatch" viewBox="0 0 36 12" aria-hidden="true">
      <line x1="2" y1="6" x2="34" y2="6" stroke="${s.color}" stroke-width="4" stroke-linecap="round" ${dash}/>
      <circle cx="18" cy="6" r="5" fill="${s.color}" stroke="#fff" stroke-width="1.5"/></svg>`;
  }

  function renderSide(root) {
    const side = root.querySelector('#rt-side');
    if (!view) {
      side.innerHTML = `
        <div class="empty">${ui.icon('route')}
          <h2>Chọn nhân viên kinh doanh</h2>
          <p class="muted">Chọn Miền, Khu vực rồi NVKD để xem các tuyến và đường nối điểm khách hàng.</p>
        </div>`;
      ui.refreshIcons();
      return;
    }
    const rep = DATA.reps[state.rep];
    const totalKh = view.routes.reduce((s, r) => s + r.total, 0);
    side.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>${ui.esc(rep.name)}</h2>
          <p class="muted">Mã ${ui.esc(rep.code)} · ${view.routes.length} tuyến · ${n(totalKh)} khách hàng</p>
        </div>
        ${state.selected !== null ? `<button class="btn btn-sm" data-show-all>Xem tất cả</button>` : ''}
      </div>
      <div class="rt-list">
        ${view.routes.map((r) => {
          const open = state.selected === r.idx;
          const hidden = state.hidden.has(r.idx);
          return `
          <div class="rt-card ${open ? 'open' : ''} ${hidden ? 'is-hidden' : ''}">
            <div class="rt-card-head">
              <button class="rt-card-main" data-route="${r.idx}" aria-expanded="${open}">
                ${swatch(r.no)}
                <span class="rt-card-title">
                  <span class="strong">${ui.esc(r.name)}</span>
                  <span class="cell-sub">${ui.esc(r.code)} · ${style(r.no).label}</span>
                </span>
                <span class="rt-card-meta">
                  <span class="strong">${n(r.total)} KH</span>
                  <span class="cell-sub">~${r.length.toFixed(1)} km</span>
                </span>
              </button>
              <button class="btn btn-icon btn-ghost" data-toggle="${r.idx}"
                aria-label="${hidden ? 'Hiện' : 'Ẩn'} ${ui.esc(r.name)} trên bản đồ" title="${hidden ? 'Hiện' : 'Ẩn'} trên bản đồ">
                ${ui.icon(hidden ? 'eye-off' : 'eye')}</button>
            </div>
            ${open ? `
              <ol class="rt-stops">
                ${r.stops.map((c, i) => `
                  <li><button class="rt-stop" data-stop="${ui.esc(c.id)}">
                    <span class="rt-seq" style="background:${style(r.no).color}">${i + 1}</span>
                    <span class="rt-stop-text"><span>${ui.esc(c.name)}</span>
                      <span class="cell-sub">${ui.esc(c.address)}</span></span>
                  </button></li>`).join('')}
                ${r.missing.map((c) => `
                  <li><button class="rt-stop" data-stop="${ui.esc(c.id)}">
                    <span class="rt-seq rt-seq-missing">–</span>
                    <span class="rt-stop-text"><span>${ui.esc(c.name)}</span>
                      <span class="cell-sub">[Chưa có tọa độ] ${ui.esc(c.address)}</span></span>
                  </button></li>`).join('')}
              </ol>` : ''}
          </div>`;
        }).join('')}
      </div>
      <div class="panel-foot">
        <p class="cell-sub">Thứ tự đi là gợi ý theo khoảng cách đường chim bay giữa các tọa độ gần đúng
          (tâm phường/xã, quận/huyện). Nhiều khách cùng phường có thể trùng một điểm.</p>
      </div>`;
    ui.refreshIcons();
  }

  // ── Bản đồ ──────────────────────────────────────────────────
  function geojson() {
    const lines = [];
    const stops = [];
    if (view) {
      view.routes.forEach((r) => {
        if (state.hidden.has(r.idx)) return;
        if (r.stops.length >= 2) {
          lines.push({ type: 'Feature', properties: { idx: r.idx, no: r.no },
            geometry: { type: 'LineString', coordinates: r.stops.map(pt) } });
        }
        r.stops.forEach((c, i) => stops.push({
          type: 'Feature',
          properties: { idx: r.idx, no: r.no, seq: i + 1, id: c.id, color: style(r.no).color },
          geometry: { type: 'Point', coordinates: pt(c) },
        }));
      });
    }
    return {
      lines: { type: 'FeatureCollection', features: lines },
      stops: { type: 'FeatureCollection', features: stops },
    };
  }

  function addLayers() {
    const data = geojson();
    map.addSource('rt-lines', { type: 'geojson', data: data.lines });
    map.addSource('rt-stops', { type: 'geojson', data: data.stops });

    map.addLayer({ id: 'rt-casing', type: 'line', source: 'rt-lines',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#FFFFFF', 'line-width': 7, 'line-opacity': 0.9 } });
    STYLES.forEach((s, i) => {
      const paint = { 'line-color': s.color, 'line-width': 4 };
      if (s.dash) paint['line-dasharray'] = s.dash;
      map.addLayer({ id: `rt-line-${i + 1}`, type: 'line', source: 'rt-lines',
        filter: ['==', ['get', 'no'], i + 1],
        layout: { 'line-join': 'round', 'line-cap': s.dash ? 'butt' : 'round' }, paint });
    });
    map.addLayer({ id: 'rt-stop', type: 'circle', source: 'rt-stops',
      paint: { 'circle-color': ['get', 'color'], 'circle-radius': 10, 'circle-stroke-width': 2, 'circle-stroke-color': '#FFFFFF' } });
    map.addLayer({ id: 'rt-seq', type: 'symbol', source: 'rt-stops',
      layout: { 'text-field': ['to-string', ['get', 'seq']], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': true },
      paint: { 'text-color': '#FFFFFF' } });

    map.on('click', 'rt-stop', (e) => {
      const f = e.features[0];
      showStop(f.properties.id, f.properties.seq);
    });
    map.on('mouseenter', 'rt-stop', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'rt-stop', () => { map.getCanvas().style.cursor = ''; });
  }

  function applyHighlight() {
    if (!map || !map.getLayer('rt-stop')) return;
    const sel = state.selected;
    const dim = (on, off) => (sel === null ? on : ['case', ['==', ['get', 'idx'], sel], on, off]);
    STYLES.forEach((_, i) => map.setPaintProperty(`rt-line-${i + 1}`, 'line-opacity', dim(1, 0.15)));
    map.setPaintProperty('rt-casing', 'line-opacity', dim(0.9, 0.1));
    map.setPaintProperty('rt-stop', 'circle-opacity', dim(1, 0.2));
    map.setPaintProperty('rt-stop', 'circle-stroke-opacity', dim(1, 0.2));
    map.setPaintProperty('rt-seq', 'text-opacity', dim(1, 0));
  }

  function refreshMap(fit) {
    if (!map || !map.getSource('rt-lines')) return;
    const data = geojson();
    map.getSource('rt-lines').setData(data.lines);
    map.getSource('rt-stops').setData(data.stops);
    applyHighlight();
    if (!fit) return;
    const pts = (state.selected !== null
      ? view.routes.filter((r) => r.idx === state.selected)
      : (view ? view.routes.filter((r) => !state.hidden.has(r.idx)) : [])
    ).flatMap((r) => r.stops.map(pt));
    if (pts.length) {
      const b = pts.reduce((acc, p) => acc.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
      map.fitBounds(b, { padding: 60, maxZoom: 14, duration: 600 });
    } else if (!view) {
      map.fitBounds(DMS.maps.VN_BOUNDS, { padding: 24, duration: 600 });
    }
  }

  let popup = null;
  function showStop(id, seq) {
    const c = DATA.index.get(id);
    if (!c || !map) return;
    if (popup) popup.remove();
    if (c.lat == null) { ui.toast('Khách hàng này chưa có tọa độ', 'warn'); return; }
    const r = DATA.routes[c.route];
    popup = new maplibregl.Popup({ maxWidth: '300px', offset: 12 })
      .setLngLat(pt(c))
      .setHTML(`
        <div class="map-pop">
          <div class="label">${ui.esc(r.name)}${seq ? ` · Điểm ${seq}` : ''} · ${ui.esc(DATA.channels[c.channel])}</div>
          <div class="strong">${ui.esc(c.name)}</div>
          <div class="cell-sub">${ui.esc(c.address)}</div>
          <div class="cell-sub">Mã KH ${ui.esc(c.id)}${c.phone ? ` · <a href="tel:${ui.esc(c.phone)}">${ui.esc(c.phone)}</a>` : ''}</div>
        </div>`)
      .addTo(map);
    map.easeTo({ center: pt(c), zoom: Math.max(map.getZoom(), 13), duration: 500 });
  }

  // ── Màn hình ────────────────────────────────────────────────
  function update(root, { fit = true } = {}) {
    view = buildView();
    renderFilters(root);
    renderSide(root);
    refreshMap(fit);
  }

  async function render(el) {
    DATA = DMS.customerData && DMS.customerData.load();
    if (!DATA) {
      el.innerHTML = `<div class="note err">Chưa có dữ liệu khách hàng. Chạy <code>python tools/import_dm_kh.py</code>.</div>`;
      return;
    }
    if (map) { map.remove(); map = null; }

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Tuyến</h1>
          <p class="muted">Tuyến thăm viếng của nhân viên kinh doanh. Mỗi NVKD có 5 tuyến; điểm khách hàng được nối theo thứ tự đi gợi ý.</p>
        </div>
      </div>
      <section class="panel">
        <div class="rt-filters" id="rt-filters"></div>
      </section>
      <div class="rt-layout">
        <section class="panel rt-side" id="rt-side"></section>
        <section class="panel rt-map-panel"><div class="rt-map" id="rt-map"></div></section>
      </div>`;

    el.addEventListener('change', (e) => {
      const key = e.target.dataset.filter;
      if (!key) return;
      state[key] = e.target.value;
      if (key === 'region') { state.area = ''; state.rep = ''; }
      if (key === 'area') state.rep = '';
      state.selected = null;
      state.hidden.clear();
      if (popup) popup.remove();
      update(el);
    });

    el.addEventListener('click', (e) => {
      const routeBtn = e.target.closest('[data-route]');
      const toggle = e.target.closest('[data-toggle]');
      const stop = e.target.closest('[data-stop]');
      if (toggle) {
        const idx = +toggle.dataset.toggle;
        if (state.hidden.has(idx)) state.hidden.delete(idx); else state.hidden.add(idx);
        if (state.selected === idx) state.selected = null;
        renderSide(el);
        refreshMap(false);
      } else if (routeBtn) {
        const idx = +routeBtn.dataset.route;
        state.selected = state.selected === idx ? null : idx;
        state.hidden.delete(idx);
        renderSide(el);
        refreshMap(true);
      } else if (stop) {
        const r = view.routes.find((x) => x.stops.some((c) => c.id === stop.dataset.stop) || x.missing.some((c) => c.id === stop.dataset.stop));
        const seq = r ? r.stops.findIndex((c) => c.id === stop.dataset.stop) + 1 : 0;
        showStop(stop.dataset.stop, seq || null);
        if (window.matchMedia('(max-width: 1023px)').matches) el.querySelector('#rt-map').scrollIntoView({ behavior: 'smooth' });
      } else if (e.target.closest('[data-show-all]')) {
        state.selected = null;
        renderSide(el);
        refreshMap(true);
      }
    });

    view = buildView();
    renderFilters(el);
    renderSide(el);
    const created = await DMS.maps.create(el.querySelector('#rt-map'));
    if (!created) return;
    map = created;
    addLayers();
    refreshMap(true);
  }

  router.register('/tuyen', {
    title: 'Tuyến',
    icon: 'route',
    roles: ['admin', 'gdkv'],
    render,
  });
})();
