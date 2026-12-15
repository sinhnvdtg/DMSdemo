/* ============================================================
   Chức năng: Khách hàng (#/khach-hang)
   Dữ liệu: data/customers.js (sinh từ DM_KH.XLSX)
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const PAGE_SIZE = 50;

  // ── Dữ liệu ─────────────────────────────────────────────────
  let ALL = null;  // toàn bộ danh mục (nạp lười)
  let DATA = null; // dữ liệu theo phạm vi người đăng nhập, gán khi mở màn hình

  /**
   * Dữ liệu khách hàng trong phạm vi người đăng nhập: rows chỉ gồm khách
   * thuộc miền / khu vực / NVKD của họ; index vẫn đủ để tra cứu theo mã.
   */
  let SCOPED = null;
  let SCOPED_FOR = null;
  function load() {
    const all = loadAll();
    if (!all) return null;
    const u = DMS.session.user();
    const key = u ? u.username : '';
    if (SCOPED && SCOPED_FOR === key) return SCOPED;
    SCOPED_FOR = key;
    SCOPED = !u || u.role === 'admin' ? all : { ...all, rows: all.rows.filter(DMS.session.inScopeCustomer) };
    return SCOPED;
  }

  function loadAll() {
    if (ALL) return ALL;
    const raw = window.DMS_DATA && window.DMS_DATA.customers;
    if (!raw) return null;
    const f = Object.fromEntries(raw.fields.map((name, i) => [name, i]));
    const today = new Date().toISOString().slice(0, 10);

    const rows = raw.rows.map((r) => {
      const c = {
        id: r[f.id],
        name: r[f.name],
        channel: r[f.channel],
        region: r[f.region],
        area: r[f.area],
        district: r[f.district],
        rep: r[f.rep],
        city: r[f.city],
        address: r[f.address],
        phone: r[f.phone],
        email: r[f.email],
        startDate: r[f.startDate],
        endDate: r[f.endDate],
        route: f.route === undefined ? -1 : r[f.route],
        lat: f.lat === undefined ? null : r[f.lat],
        lng: f.lng === undefined ? null : r[f.lng],
        geo: f.geo === undefined ? -1 : r[f.geo],
        regionExcel: f.regionExcel === undefined ? r[f.region] : r[f.regionExcel],
      };
      c.active = !c.endDate || c.endDate > today;
      // Chuỗi tìm kiếm: bỏ dấu, chữ thường
      c.search = fold([c.id, c.name, c.address, c.phone, c.email,
        raw.cities[c.city], c.rep >= 0 ? raw.reps[c.rep].name : '',
        c.route >= 0 ? raw.routes[c.route].code : ''].join(' '));
      return c;
    });

    ALL = { ...raw, rows, geoLevels: raw.geoLevels || [] };
    ALL.index = new Map(rows.map((c) => [c.id, c]));
    if (DMS.visits) DMS.visits.applyOverrides(rows, ALL.index); // tọa độ NVKD định vị tại điểm bán
    return ALL;
  }

  function fold(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  }

  // ── Trạng thái màn hình (giữ khi chuyển qua lại) ─────────────
  const state = {
    q: '', region: '', area: '', rep: '', route: '',
    sort: 'name', dir: 1, page: 1, view: 'list',
  };

  // ── Bộ lọc liên kết cha → con ───────────────────────────────
  // Chuỗi: Miền → Khu vực → NVKD → Tuyến. Mỗi cấp chỉ hiện giá trị thuộc các
  // cấp CHA đang chọn (kèm số KH); đổi một cấp thì xóa mọi cấp con.
  // Từ khóa tìm kiếm áp dụng chung cho mọi cấp.
  const CHAIN = ['region', 'area', 'rep', 'route'];
  const FACETS = CHAIN;
  const CHILDREN = Object.fromEntries(CHAIN.map((k, i) => [k, CHAIN.slice(i + 1)]));
  const FACET_LABEL = { region: 'Miền', area: 'Khu vực', rep: 'NVKD', route: 'Tuyến' };

  function facetValue(c, key) {
    return String(c[key]);
  }

  function matcher(except) {
    const q = fold(state.q.trim());
    const active = FACETS.filter((k) => k !== except && state[k] !== '');
    return (c) => (!q || c.search.includes(q)) && active.every((k) => facetValue(c, k) === state[k]);
  }

  /** Bộ lọc dùng để đếm cho một cấp: cấp cha + trạng thái (cấp con bị bỏ qua). */
  function parentMatcher(key) {
    const q = fold(state.q.trim());
    const i = CHAIN.indexOf(key);
    const active = CHAIN.slice(0, i).filter((k) => state[k] !== '');
    return (c) => (!q || c.search.includes(q)) && active.every((k) => facetValue(c, k) === state[k]);
  }

  function facetCounts(key) {
    const counts = {};
    const ok = parentMatcher(key);
    DATA.rows.forEach((c) => { if (ok(c)) { const v = facetValue(c, key); counts[v] = (counts[v] || 0) + 1; } });
    return counts;
  }

  function filtered() {
    const out = DATA.rows.filter(matcher(null));
    const key = SORTERS[state.sort];
    out.sort((a, b) => key(a).localeCompare(key(b), 'vi', { numeric: true }) * state.dir);
    return out;
  }

  const SORTERS = {
    id: (c) => c.id,
    name: (c) => c.name,
    channel: (c) => DATA.channels[c.channel],
    area: (c) => DATA.areas[c.area].name,
    city: (c) => DATA.cities[c.city],
    rep: (c) => (c.rep >= 0 ? DATA.reps[c.rep].name : '~'),
    route: (c) => (c.route >= 0 ? DATA.routes[c.route].code : '~'),
  };

  function facetLabel(key, value) {
    if (value === '-1') return key === 'route' ? '[Chưa xếp tuyến]' : '[Chưa gán]';
    if (key === 'channel') return DATA.channels[value];
    if (key === 'route') return DATA.routes[value].name;
    const list = { region: DATA.regions, area: DATA.areas, rep: DATA.reps }[key];
    return list[value].name;
  }

  // ── Hiển thị ────────────────────────────────────────────────
  const CHANNEL_ICON = ['store', 'building-2'];
  const n = (x) => x.toLocaleString('vi-VN');

  function channelText(c) {
    return `<span class="row" style="gap:6px">${ui.icon(CHANNEL_ICON[c.channel])}${ui.esc(DATA.channels[c.channel])}</span>`;
  }

  function statusBadge(c) {
    return c.active ? ui.badge('Đang cộng tác', 'ok') : ui.badge('Ngừng cộng tác', 'neutral');
  }

  function routeName(c) {
    return c.route >= 0 ? DATA.routes[c.route].name : '[Chưa xếp tuyến]';
  }

  function repName(c) {
    return c.rep >= 0 ? DATA.reps[c.rep].name : '[Chưa gán]';
  }

  function facetSelect(key, allLabel) {
    const disabled = key === 'route' && state.rep === '';
    const counts = disabled ? {} : facetCounts(key);
    let values = Object.keys(counts);
    if (state[key] !== '' && !values.includes(state[key])) values.push(state[key]); // giữ lựa chọn hiện tại
    values = values
      .map((v) => ({ v, label: facetLabel(key, v) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true }));
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const opts = values.map(({ v, label }) =>
      `<option value="${ui.esc(v)}" ${v === state[key] ? 'selected' : ''}>${ui.esc(label)} (${n(counts[v] || 0)})</option>`).join('');
    return `
      <label class="field">
        <span class="field-label">${FACET_LABEL[key]}</span>
        <select class="input" data-filter="${key}" ${disabled ? 'disabled' : ''}>
          <option value="">${disabled ? 'Chọn NVKD trước' : `${allLabel} (${n(total)})`}</option>${opts}
        </select>
      </label>`;
  }

  function renderFacets() {
    return `
      ${facetSelect('region', 'Tất cả miền')}
      ${facetSelect('area', 'Tất cả khu vực')}
      ${facetSelect('rep', 'Tất cả NVKD')}
      ${facetSelect('route', 'Tất cả tuyến')}`;
  }

  function renderChips() {
    const chips = FACETS.filter((k) => state[k] !== '').map((k) => `
      <button class="chip" data-clear="${k}" aria-label="Bỏ lọc ${FACET_LABEL[k]}">
        <span class="chip-key">${FACET_LABEL[k]}:</span> ${ui.esc(facetLabel(k, state[k]))} ${ui.icon('x')}
      </button>`);
    if (state.q.trim()) {
      chips.unshift(`<button class="chip" data-clear="q"><span class="chip-key">Từ khóa:</span> “${ui.esc(state.q.trim())}” ${ui.icon('x')}</button>`);
    }
    return chips.join('');
  }

  function renderSummary(list) {
    const dl = list.filter((c) => c.channel === 0).length;
    const reps = new Set(list.filter((c) => c.rep >= 0).map((c) => c.rep)).size;
    const routes = new Set(list.filter((c) => c.route >= 0).map((c) => c.route)).size;
    const pct = (x) => (list.length ? Math.round((x / list.length) * 100) : 0);
    const tiles = [
      ['users', 'Khách hàng', n(list.length), `trên ${n(DATA.rows.length)} trong danh mục`],
      ['store', 'Đại lý', n(dl), `${pct(dl)}% kết quả`],
      ['building-2', 'Showroom', n(list.length - dl), `${pct(list.length - dl)}% kết quả`],
      ['user-check', 'NVKD phụ trách', n(reps), `${n(routes)} tuyến`],
    ];
    return tiles.map(([icon, label, value, sub]) => `
      <div class="kpi">
        <div class="kpi-icon">${ui.icon(icon)}</div>
        <div class="kpi-body">
          <div class="kpi-label">${label}</div>
          <div class="kpi-value">${value}</div>
          <div class="kpi-sub">${sub}</div>
        </div>
      </div>`).join('');
  }

  function sortHeader(key, label) {
    const active = state.sort === key;
    const arrow = active ? (state.dir === 1 ? 'arrow-up' : 'arrow-down') : 'arrow-up-down';
    return `<th aria-sort="${active ? (state.dir === 1 ? 'ascending' : 'descending') : 'none'}">
      <button class="th-sort ${active ? 'active' : ''}" data-sort="${key}">${label}${ui.icon(arrow)}</button></th>`;
  }

  function renderTable(page) {
    return `
      <div class="table-scroll cust-table">
        <table class="table">
          <thead><tr>
            ${sortHeader('id', 'Mã KH')}
            ${sortHeader('name', 'Khách hàng')}
            ${sortHeader('channel', 'Kênh')}
            ${sortHeader('area', 'Khu vực')}
            ${sortHeader('city', 'Tỉnh/TP')}
            ${sortHeader('rep', 'NVKD phụ trách')}
            ${sortHeader('route', 'Tuyến')}
            <th>Trạng thái</th>
          </tr></thead>
          <tbody>
            ${page.map((c) => `
              <tr class="clickable" data-id="${ui.esc(c.id)}" tabindex="0">
                <td class="mono strong">${ui.esc(c.id)}</td>
                <td class="cell-main"><div class="strong">${ui.esc(c.name)}</div><div class="cell-sub truncate">${ui.esc(c.address)}</div></td>
                <td>${channelText(c)}</td>
                <td>${ui.esc(DATA.areas[c.area].name)}<div class="cell-sub">${ui.esc(DATA.regions[c.region].name)}</div></td>
                <td>${ui.esc(DATA.cities[c.city])}</td>
                <td>${ui.esc(repName(c))}</td>
                <td>${c.route >= 0 ? `<span class="tag">${ui.esc(routeName(c))}</span>` : '<span class="cell-sub">[Chưa xếp]</span>'}</td>
                <td>${statusBadge(c)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function renderCards(page) {
    return `<div class="cust-cards">${page.map((c) => `
      <button class="cust-card" data-id="${ui.esc(c.id)}">
        <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px">
          <span class="strong">${ui.esc(c.name)}</span>
          ${ui.icon('chevron-right')}
        </div>
        <div class="cell-sub">${ui.esc(c.id)} · ${ui.esc(DATA.cities[c.city])}</div>
        <div class="row" style="flex-wrap:wrap">${channelText(c)}${c.route >= 0 ? `<span class="tag">${ui.esc(routeName(c))}</span>` : ''}${statusBadge(c)}</div>
        <div class="cell-sub">NVKD: ${ui.esc(repName(c))}</div>
      </button>`).join('')}</div>`;
  }

  function renderPager(total) {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    return `
      <div class="panel-foot pager">
        <span class="muted">Trang <span class="strong">${state.page}</span> / ${pages}</span>
        <div class="row">
          <button class="btn btn-icon" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''} aria-label="Trang trước">${ui.icon('chevron-left')}</button>
          <button class="btn btn-icon" data-page="${state.page + 1}" ${state.page >= pages ? 'disabled' : ''} aria-label="Trang sau">${ui.icon('chevron-right')}</button>
        </div>
      </div>`;
  }

  function renderResults(root) {
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    state.page = Math.min(state.page, pages);
    const page = list.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    const from = list.length ? (state.page - 1) * PAGE_SIZE + 1 : 0;
    const to = Math.min(list.length, state.page * PAGE_SIZE);

    root.querySelector('#cust-facets').innerHTML = renderFacets();
    root.querySelector('#cust-kpis').innerHTML = renderSummary(list);
    root.querySelectorAll('[data-view]').forEach((b) => {
      const on = b.dataset.view === state.view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    root.querySelector('#cust-results').hidden = state.view !== 'list';
    root.querySelector('#cust-map-panel').hidden = state.view !== 'map';
    if (state.view === 'map') {
      renderMapHead(root, list);
      DMS.customerMap.update(list, { DATA, index: DATA.index, onOpen: openDetail });
    }
    root.querySelector('#cust-results').innerHTML = state.view !== 'list' ? '' : `
      <div class="panel-head">
        <div>
          <h2>Danh sách khách hàng</h2>
          <p class="muted">${list.length ? `Hiển thị ${n(from)}–${n(to)} trên ${n(list.length)} khách hàng` : 'Không có khách hàng phù hợp'}</p>
        </div>
      </div>
      ${list.length
        ? `${renderTable(page)}${renderCards(page)}${renderPager(list.length)}`
        : `<div class="empty">${ui.icon('search-x')}<h2>Không tìm thấy khách hàng</h2>
             <p class="muted">Không có khách hàng khớp với từ khóa “${ui.esc(state.q.trim())}” trong phạm vi lọc hiện tại.</p>
             <button class="btn" data-reset>Xóa toàn bộ bộ lọc</button></div>`}`;
    const chips = renderChips();
    root.querySelector('#cust-chips').innerHTML = chips
      ? `${chips}<button class="btn btn-ghost btn-sm" data-reset>Xóa tất cả</button>` : '';
    root.querySelector('#cust-chips').hidden = !chips;
    const active = FACETS.filter((k) => state[k] !== '').length;
    root.querySelector('#cust-filter-count').textContent = active ? String(active) : '';
    ui.refreshIcons();
  }

  // ── Bản đồ ──────────────────────────────────────────────────
  function renderMapHead(root, list) {
    const onMap = list.filter((c) => c.lat != null);
    const missing = list.length - onMap.length;
    const exact = onMap.filter((c) => c.geo <= 1).length;
    root.querySelector('#cust-map-head').innerHTML = `
      <div>
        <h2>Bản đồ khách hàng</h2>
        <p class="muted">${n(onMap.length)} khách hàng trên bản đồ${missing ? ` · ${n(missing)} chưa có tọa độ` : ''}
          · ${n(exact)} theo đường/phường, ${n(onMap.length - exact)} theo quận/tỉnh</p>
      </div>
      <div class="map-legend" aria-label="Chú giải">
        <span><i class="lg-dot"></i>Đại lý</span>
        <span><i class="lg-ring"></i>Showroom</span>
        <span><i class="lg-cluster">12</i>Cụm khách hàng</span>
      </div>`;
  }

  // ── Chi tiết khách hàng ─────────────────────────────────────
  function openDetail(id) {
    const all = loadAll();
    const c = all && all.index.get(id);
    if (!c) return;
    if (!DATA) DATA = load();
    const district = DATA.districts[c.district];
    const fmt = (d) => (d ? d.split('-').reverse().join('/') : '—');
    const line = (label, value) => `<div class="kv"><span class="label">${label}</span><span>${value}</span></div>`;

    const overlay = document.createElement('div');
    overlay.className = 'sheet-overlay';
    overlay.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="cust-detail-title">
        <div class="sheet-head">
          <div class="stack" style="gap:6px;min-width:0">
            <span class="label">Mã KH ${ui.esc(c.id)}</span>
            <h2 id="cust-detail-title">${ui.esc(c.name)}</h2>
            <div class="row" style="flex-wrap:wrap">${channelText(c)}${statusBadge(c)}</div>
          </div>
          <button class="btn btn-icon btn-ghost" data-close aria-label="Đóng">${ui.icon('x')}</button>
        </div>
        <div class="sheet-body">
          <section class="sheet-section">
            <h3>Liên hệ</h3>
            ${line('Địa chỉ', ui.esc(c.address) || '—')}
            ${line('Tỉnh/TP', ui.esc(DATA.cities[c.city]))}
            ${line('Điện thoại', c.phone ? `<a href="tel:${ui.esc(c.phone)}">${ui.esc(c.phone)}</a>` : '—')}
            ${line('Email', c.email ? `<a href="mailto:${ui.esc(c.email)}">${ui.esc(c.email)}</a>` : '—')}
          </section>
          <section class="sheet-section">
            <h3>Phân bổ</h3>
            ${line('Miền', ui.esc(DATA.regions[c.region].name) + (c.regionExcel !== c.region
              ? ` ${ui.badge(`Excel ghi: ${DATA.regions[c.regionExcel].name}`, 'warn')}` : ''))}
            ${line('Khu vực', ui.esc(DATA.areas[c.area].name))}
            ${line('Điểm bán / Showroom', `${ui.esc(district.name)} <span class="label">(${ui.esc(district.code)})</span>`)}
            ${line('Tuyến', c.route >= 0
              ? `${ui.esc(routeName(c))} <span class="label">(${ui.esc(DATA.routes[c.route].code)})</span>` : '[Chưa xếp tuyến]')}
            ${line('NVKD phụ trách', c.rep >= 0
              ? `${ui.esc(DATA.reps[c.rep].name)} <span class="label">(${ui.esc(DATA.reps[c.rep].code)})</span>` : '[Chưa gán]')}
          </section>
          <section class="sheet-section">
            <h3>Cộng tác</h3>
            ${line('Ngày bắt đầu', fmt(c.startDate))}
            ${line('Ngày kết thúc', fmt(c.endDate))}
          </section>
          <section class="sheet-section">
            <h3>Vị trí</h3>
            ${c.lat != null ? `
              ${line('Tọa độ', `<span class="mono">${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}</span>`)}
              ${line('Độ chính xác', c.gps
                ? `${ui.badge('GPS tại điểm bán', 'ok')} <span class="label">sai số ${c.gps.acc} m · ${ui.esc(c.gps.by)} · ${new Date(c.gps.at).toLocaleDateString('vi-VN')}</span>`
                : ui.badge(DATA.geoLevels[c.geo] || '—', c.geo <= 1 ? 'info' : 'warn'))}
              ${line('Xem bản đồ', `<a href="https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=16/${c.lat}/${c.lng}" target="_blank" rel="noopener">Mở trên OpenStreetMap</a>`)}`
              : line('Tọa độ', '[Chưa có]')}
          </section>
          ${c.gps ? '' : '<div class="note">Tọa độ hiện tại là gần đúng, tính từ địa chỉ. Tọa độ chính xác sẽ được cập nhật khi NVKD định vị tại điểm bán.</div>'}
        </div>
      </div>`;

    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-close]')) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    ui.refreshIcons();
    overlay.querySelector('[data-close]').focus();
  }

  // ── Màn hình ────────────────────────────────────────────────
  function render(el) {
    DATA = load();
    if (!DATA) {
      el.innerHTML = `<div class="note err">Chưa có dữ liệu khách hàng. Chạy <code>python tools/import_dm_kh.py</code> để tạo <code>data/customers.js</code>.</div>`;
      return;
    }

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Khách hàng</h1>
          <p class="muted">Danh mục điểm bán: đại lý và showroom, phân bổ theo miền, khu vực, NVKD và tuyến.</p>
        </div>
      </div>
      <div class="kpi-grid" id="cust-kpis"></div>
      <section class="panel filter-panel">
        <div class="filter-bar">
          <div class="input-icon filter-search">
            ${ui.icon('search')}
            <label class="sr-only" for="cust-q">Tìm khách hàng</label>
            <input id="cust-q" class="input" type="search" placeholder="Tìm mã, tên, SĐT, địa chỉ, NVKD, mã tuyến…"
                   value="${ui.esc(state.q)}" autocomplete="off">
          </div>
          <button class="btn filter-toggle" data-toggle-filters aria-expanded="false" aria-controls="cust-facets">
            ${ui.icon('sliders-horizontal')}<span>Bộ lọc</span><span class="filter-count" id="cust-filter-count"></span>
          </button>
        </div>
        <div class="cust-filters" id="cust-facets"></div>
        <div class="chip-row" id="cust-chips" hidden></div>
      </section>
      <div class="view-tabs" role="tablist" aria-label="Kiểu hiển thị">
        <button class="view-tab" role="tab" data-view="list">${ui.icon('list')}<span>Danh sách</span></button>
        <button class="view-tab" role="tab" data-view="map">${ui.icon('map')}<span>Bản đồ</span></button>
      </div>
      <section class="panel" id="cust-results"></section>
      <section class="panel" id="cust-map-panel" hidden>
        <div class="panel-head" id="cust-map-head"></div>
        <div class="cust-map" id="cust-map"></div>
      </section>`;
    DMS.customerMap.destroy();
    renderResults(el); // hiện đúng panel trước, rồi mới gắn bản đồ (cần kích thước thật)
    if (state.view === 'map') {
      DMS.customerMap.mount(el.querySelector('#cust-map'), { DATA, index: DATA.index, onOpen: openDetail });
    }

    // Gắn sự kiện một lần trên el (ủy quyền); nội dung bên trong vẽ lại tự do.
    let timer;
    el.addEventListener('input', (e) => {
      if (e.target.id !== 'cust-q') return;
      clearTimeout(timer);
      timer = setTimeout(() => { state.q = e.target.value; state.page = 1; renderResults(el); }, 150);
    });

    el.addEventListener('change', (e) => {
      const key = e.target.dataset.filter;
      if (!key) return;
      state[key] = e.target.value;
      CHILDREN[key].forEach((child) => { state[child] = ''; });
      state.page = 1;
      renderResults(el);
    });

    el.addEventListener('click', (e) => {
      const sort = e.target.closest('[data-sort]');
      const pageBtn = e.target.closest('[data-page]');
      const clear = e.target.closest('[data-clear]');
      const item = e.target.closest('[data-id]');
      const toggle = e.target.closest('[data-toggle-filters]');
      const viewBtn = e.target.closest('[data-view]');
      if (viewBtn) {
        if (viewBtn.dataset.view === state.view) return;
        state.view = viewBtn.dataset.view;
        renderResults(el);
        if (state.view === 'map') {
          DMS.customerMap.mount(el.querySelector('#cust-map'), { DATA, index: DATA.index, onOpen: openDetail });
        }
      } else if (toggle) {
        const open = el.querySelector('.filter-panel').classList.toggle('filters-open');
        toggle.setAttribute('aria-expanded', String(open));
      } else if (sort) {
        const key = sort.dataset.sort;
        state.dir = state.sort === key ? -state.dir : 1;
        state.sort = key;
        renderResults(el);
      } else if (pageBtn && !pageBtn.disabled) {
        state.page = +pageBtn.dataset.page;
        renderResults(el);
        el.querySelector('#cust-results').scrollIntoView({ block: 'start', behavior: 'smooth' });
      } else if (clear) {
        const key = clear.dataset.clear;
        state[key] = '';
        if (key === 'q') el.querySelector('#cust-q').value = '';
        else CHILDREN[key].forEach((child) => { state[child] = ''; });
        state.page = 1;
        renderResults(el);
      } else if (e.target.closest('[data-reset]')) {
        Object.assign(state, { q: '', region: '', area: '', rep: '', route: '', page: 1 });
        el.querySelector('#cust-q').value = '';
        renderResults(el);
      } else if (item) {
        openDetail(item.dataset.id);
      }
    });

    el.addEventListener('keydown', (e) => {
      const row = e.target.closest('tr[data-id]');
      if (row && e.key === 'Enter') openDetail(row.dataset.id);
    });
  }

  // Dùng chung cho các màn hình khác (Tuyến…): cùng một bộ dữ liệu đã nạp
  DMS.customerData = { load, loadAll, fold, openDetail };

  router.register('/khach-hang', {
    title: 'Khách hàng',
    icon: 'store',
    roles: ['admin', 'gdkv', 'nvkd'],
    render,
  });
})();
