/* ============================================================
   Chức năng: Trang chủ (#/)
   Bản đồ toàn bộ khách hàng đã được định vị, kèm số liệu tổng quan.
   Bản đồ: DMS.customerMap (js/modules/customers-map.js)
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const n = (x) => x.toLocaleString('vi-VN');

  const state = { region: '' };

  function render(el) {
    const DATA = DMS.customerData && DMS.customerData.load();
    if (!DATA) {
      el.innerHTML = `<div class="note err">Chưa có dữ liệu khách hàng. Chạy <code>python tools/import_dm_kh.py</code>.</div>`;
      return;
    }
    const ctx = { DATA, index: DATA.index, onOpen: DMS.customerData.openDetail };

    el.innerHTML = `
      <div class="page-head home-head">
        <div>
          <h1>Bản đồ khách hàng</h1>
          <p class="muted">Vị trí các đại lý và showroom đã được định vị theo địa chỉ.</p>
        </div>
        <label class="field home-region">
          <span class="field-label">Miền</span>
          <select class="input" id="home-region"></select>
        </label>
      </div>
      <div class="kpi-grid" id="home-kpis"></div>
      <section class="panel home-map-panel">
        <div class="panel-head">
          <div>
            <h2>Điểm khách hàng</h2>
            <p class="muted" id="home-map-sub"></p>
          </div>
          <div class="map-legend" aria-label="Chú giải">
            <span><i class="lg-dot"></i>Đại lý</span>
            <span><i class="lg-ring"></i>Showroom</span>
            <span><i class="lg-cluster">12</i>Cụm khách hàng</span>
          </div>
        </div>
        <div class="home-map" id="home-map"></div>
      </section>`;

    function list() {
      return DATA.rows.filter((c) => state.region === '' || String(c.region) === state.region);
    }

    function refresh() {
      const all = list();
      const located = all.filter((c) => c.lat != null);
      const fine = located.filter((c) => c.geo <= 1).length;
      const pct = all.length ? Math.round((located.length / all.length) * 100) : 0;

      const counts = {};
      DATA.rows.forEach((c) => { counts[c.region] = (counts[c.region] || 0) + 1; });
      el.querySelector('#home-region').innerHTML = `<option value="">Toàn quốc (${n(DATA.rows.length)})</option>` +
        DATA.regions.map((r, i) => ({ r, i })).filter(({ i }) => counts[i])
          .sort((a, b) => a.r.name.localeCompare(b.r.name, 'vi'))
          .map(({ r, i }) => `<option value="${i}" ${String(i) === state.region ? 'selected' : ''}>${ui.esc(r.name)} (${n(counts[i])})</option>`)
          .join('');

      const tiles = [
        ['map-pin', 'Đã định vị', n(located.length), `${pct}% trên ${n(all.length)} khách hàng`],
        ['map-pinned', 'Theo đường, phường/xã', n(fine), 'Vị trí gần đúng mức chi tiết'],
        ['map', 'Theo quận/huyện, tỉnh', n(located.length - fine), 'Vị trí gần đúng mức thô'],
        ['map-pin-off', 'Chưa định vị', n(all.length - located.length), 'Chưa tra được tọa độ'],
      ];
      el.querySelector('#home-kpis').innerHTML = tiles.map(([icon, label, value, sub]) => `
        <div class="kpi">
          <div class="kpi-icon">${ui.icon(icon)}</div>
          <div class="kpi-body">
            <div class="kpi-label">${label}</div>
            <div class="kpi-value">${value}</div>
            <div class="kpi-sub">${sub}</div>
          </div>
        </div>`).join('');
      el.querySelector('#home-map-sub').textContent =
        `${n(located.length)} điểm trên bản đồ. Bấm cụm để phóng to, bấm điểm để xem khách hàng.`;
      ui.refreshIcons();
      DMS.customerMap.update(located, ctx);
    }

    el.querySelector('#home-region').addEventListener('change', (e) => {
      state.region = e.target.value;
      refresh();
    });

    DMS.customerMap.destroy();
    refresh();
    DMS.customerMap.mount(el.querySelector('#home-map'), ctx);
  }

  router.register('/', {
    title: 'Trang chủ',
    icon: 'layout-dashboard',
    roles: ['admin', 'gdkv', 'nvkd'],
    render,
  });
})();
