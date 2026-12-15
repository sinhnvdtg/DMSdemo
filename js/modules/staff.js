/* ============================================================
   Chức năng: Nhân viên KD (#/nhan-vien)
   Cây tổ chức Miền → Khu vực → NVKD → Danh sách khách hàng.
   NVKD có khách ở nhiều khu vực thì hiện dưới mỗi khu vực đó,
   kèm số khách của riêng khu vực ấy.
   Dữ liệu: DMS.customerData (data/customers.js)
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const n = (x) => x.toLocaleString('vi-VN');
  const byName = (a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true });
  const PAGE = 50;

  // sel: 'all' | 'r:<miền>' | 'a:<khu vực>' | 'p:<khu vực>:<nvkd>'
  const state = { q: '', sel: 'all', open: new Set(), custQ: '', page: 1 };
  let DATA = null;
  let TREE = null;

  // ── Dựng cây ────────────────────────────────────────────────
  function stats(list) {
    const s = { total: list.length, active: 0, dealer: 0, showroom: 0, located: 0, routes: new Set(), reps: new Set() };
    list.forEach((c) => {
      if (c.active) s.active += 1;
      if (DATA.channels[c.channel] === 'Đại lý') s.dealer += 1; else s.showroom += 1;
      if (c.lat != null) s.located += 1;
      if (c.route >= 0) s.routes.add(c.route);
      if (c.rep >= 0) s.reps.add(c.rep);
    });
    return s;
  }

  function buildTree() {
    const regions = new Map();
    DATA.rows.forEach((c) => {
      if (!regions.has(c.region)) regions.set(c.region, new Map());
      const areas = regions.get(c.region);
      if (!areas.has(c.area)) areas.set(c.area, new Map());
      const reps = areas.get(c.area);
      if (!reps.has(c.rep)) reps.set(c.rep, []);
      reps.get(c.rep).push(c);
    });

    // NVKD → các khu vực có khách (để ghi chú "cũng phụ trách")
    const repAreas = new Map();
    DATA.rows.forEach((c) => {
      if (c.rep < 0) return;
      if (!repAreas.has(c.rep)) repAreas.set(c.rep, new Map());
      const m = repAreas.get(c.rep);
      m.set(c.area, (m.get(c.area) || 0) + 1);
    });

    const tree = [...regions.entries()].map(([r, areas]) => {
      const areaNodes = [...areas.entries()].map(([a, reps]) => {
        const repNodes = [...reps.entries()].map(([p, list]) => ({
          key: `p:${a}:${p}`, rep: p, area: a, region: r,
          name: p >= 0 ? DATA.reps[p].name : '[Chưa gán NVKD]',
          code: p >= 0 ? DATA.reps[p].code : '',
          customers: list,
        })).sort((x, y) => (x.rep < 0) - (y.rep < 0) || byName(x, y));
        return {
          key: `a:${a}`, area: a, region: r, name: DATA.areas[a].name, reps: repNodes,
          customers: repNodes.flatMap((x) => x.customers),
        };
      }).sort(byName);
      return {
        key: `r:${r}`, region: r, name: DATA.regions[r].name, areas: areaNodes,
        customers: areaNodes.flatMap((x) => x.customers),
      };
    }).sort(byName);

    const index = new Map([['all', { key: 'all', name: 'Toàn công ty', customers: DATA.rows, regions: tree }]]);
    tree.forEach((r) => {
      index.set(r.key, r);
      r.areas.forEach((a) => { index.set(a.key, a); a.reps.forEach((p) => index.set(p.key, p)); });
    });
    return { regions: tree, index, repAreas };
  }

  // ── Cây bên trái ────────────────────────────────────────────
  function matchesQuery(node, q) {
    return !q || DMS.customerData.fold(`${node.name} ${node.code || ''}`).includes(q);
  }

  function twisty(key, open) {
    return `<button class="st-twisty" data-toggle="${key}" aria-expanded="${open}" aria-label="${open ? 'Thu gọn' : 'Mở rộng'}">
      ${ui.icon(open ? 'chevron-down' : 'chevron-right')}</button>`;
  }

  function nodeRow(node, level, { icon, count, sub, expandable, open }) {
    const selected = state.sel === node.key;
    return `
      <div class="st-node st-l${level} ${selected ? 'is-selected' : ''}" role="treeitem" aria-level="${level}"
           ${expandable ? `aria-expanded="${open}"` : ''} aria-selected="${selected}">
        ${expandable ? twisty(node.key, open) : '<span class="st-twisty-pad"></span>'}
        <button class="st-label" data-select="${node.key}">
          ${ui.icon(icon)}
          <span class="st-name">${ui.esc(node.name)}${sub ? `<span class="cell-sub">${sub}</span>` : ''}</span>
          <span class="st-count">${n(count)}</span>
        </button>
      </div>`;
  }

  function renderTree(root) {
    const q = DMS.customerData.fold(state.q.trim());
    const out = [];
    let hits = 0;
    TREE.regions.forEach((r) => {
      const areaHtml = [];
      r.areas.forEach((a) => {
        const reps = a.reps.filter((p) => matchesQuery(p, q) || matchesQuery(a, q) || matchesQuery(r, q));
        if (!reps.length) return;
        hits += q ? reps.filter((p) => matchesQuery(p, q)).length : 0;
        const open = !!q || state.open.has(a.key);
        areaHtml.push(nodeRow(a, 2, {
          icon: 'map-pinned', count: a.customers.length, sub: `${a.reps.filter((p) => p.rep >= 0).length} NVKD`,
          expandable: true, open,
        }));
        if (open) {
          areaHtml.push(`<div role="group">${reps.map((p) => nodeRow(p, 3, {
            icon: p.rep >= 0 ? 'user' : 'user-x', count: p.customers.length, sub: p.code ? `Mã ${ui.esc(p.code)}` : '',
          })).join('')}</div>`);
        }
      });
      if (!areaHtml.length) return;
      const open = !!q || state.open.has(r.key);
      out.push(nodeRow(r, 1, {
        icon: 'globe-2', count: r.customers.length, sub: `${r.areas.length} khu vực`, expandable: true, open,
      }));
      if (open) out.push(`<div role="group">${areaHtml.join('')}</div>`);
    });

    root.querySelector('#st-tree').innerHTML = `
      ${nodeRow(TREE.index.get('all'), 0, { icon: 'building-2', count: DATA.rows.length, sub: `${TREE.regions.length} miền · ${n(TREE.repAreas.size)} NVKD` })}
      ${out.join('') || '<p class="cell-sub st-none">Không tìm thấy NVKD phù hợp.</p>'}`;
    root.querySelector('#st-tree-sub').textContent = q ? `${n(hits)} NVKD khớp từ khóa` : 'Bấm để xem chi tiết, mũi tên để mở cấp con';
    ui.refreshIcons();
  }

  // ── Chi tiết bên phải ───────────────────────────────────────
  function crumbs(node) {
    const parts = [['all', 'Toàn công ty']];
    if (node.region !== undefined) parts.push([`r:${node.region}`, DATA.regions[node.region].name]);
    if (node.area !== undefined) parts.push([`a:${node.area}`, DATA.areas[node.area].name]);
    if (node.rep !== undefined) parts.push([node.key, node.name]);
    return `<nav class="st-crumbs" aria-label="Cấp tổ chức">${parts.map(([k, label], i) => i === parts.length - 1
      ? `<span aria-current="page">${ui.esc(label)}</span>`
      : `<button class="st-crumb" data-select="${k}">${ui.esc(label)}</button>${ui.icon('chevron-right')}`).join('')}</nav>`;
  }

  function kpis(s, isRep) {
    const tiles = isRep
      ? [['store', 'Khách hàng', n(s.total), `${n(s.active)} đang cộng tác`],
         ['warehouse', 'Đại lý', n(s.dealer), `${n(s.showroom)} showroom`],
         ['route', 'Tuyến', n(s.routes.size), 'Tuyến có khách trong khu vực'],
         ['map-pin', 'Đã định vị', n(s.located), `${s.total ? Math.round((s.located / s.total) * 100) : 0}% khách hàng`]]
      : [['store', 'Khách hàng', n(s.total), `${n(s.active)} đang cộng tác`],
         ['users', 'NVKD', n(s.reps.size), 'Có khách hàng phụ trách'],
         ['warehouse', 'Đại lý', n(s.dealer), `${n(s.showroom)} showroom`],
         ['map-pin', 'Đã định vị', n(s.located), `${s.total ? Math.round((s.located / s.total) * 100) : 0}% khách hàng`]];
    return `<div class="kpi-grid st-kpis">${tiles.map(([icon, label, value, sub]) => `
      <div class="kpi"><div class="kpi-icon">${ui.icon(icon)}</div>
        <div class="kpi-body"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div>
      </div>`).join('')}</div>`;
  }

  /** Bảng cấp con (miền, khu vực, NVKD) của một nút miền/khu vực/toàn công ty. */
  function childTable(node) {
    let rows; let label;
    if (node.key === 'all') { rows = node.regions; label = 'Miền'; }
    else if (node.areas) { rows = node.areas; label = 'Khu vực'; }
    else { rows = node.reps; label = 'Nhân viên kinh doanh'; }
    return `
      <div class="panel-head"><div><h2>${label} trực thuộc</h2><p class="muted">${n(rows.length)} ${label.toLowerCase()}</p></div></div>
      <div class="table-scroll">
        <table class="table">
          <thead><tr><th>${label}</th><th class="num">NVKD</th><th class="num">Khách hàng</th><th class="num">Đại lý</th><th class="num">Showroom</th><th class="num">Đã định vị</th></tr></thead>
          <tbody>${rows.map((x) => {
            const s = stats(x.customers);
            return `<tr class="clickable" data-select="${x.key}" tabindex="0">
              <td><span class="strong">${ui.esc(x.name)}</span>${x.code ? `<div class="cell-sub">Mã ${ui.esc(x.code)}</div>` : ''}</td>
              <td class="num">${x.rep !== undefined ? '—' : n(s.reps.size)}</td>
              <td class="num">${n(s.total)}</td><td class="num">${n(s.dealer)}</td><td class="num">${n(s.showroom)}</td>
              <td class="num">${n(s.located)}</td></tr>`;
          }).join('')}</tbody>
        </table>
      </div>`;
  }

  function customerTable(node) {
    const q = DMS.customerData.fold(state.custQ.trim());
    const list = node.customers.filter((c) => !q || c.search.includes(q)).sort(byName);
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    state.page = Math.min(state.page, pages);
    const start = (state.page - 1) * PAGE;
    const rows = list.slice(start, start + PAGE);
    return `
      <div class="panel-head st-cust-head">
        <div><h2>Danh sách khách hàng</h2>
          <p class="muted">${list.length ? `Hiển thị ${n(start + 1)}–${n(start + rows.length)} trên ${n(list.length)} khách hàng` : 'Không có khách hàng phù hợp'}</p></div>
        <div class="input-icon st-cust-search">
          ${ui.icon('search')}
          <label class="sr-only" for="st-cust-q">Tìm khách hàng của NVKD</label>
          <input id="st-cust-q" class="input" type="search" placeholder="Tìm mã, tên, địa chỉ…" value="${ui.esc(state.custQ)}" autocomplete="off">
        </div>
      </div>
      <div class="table-scroll st-desktop">
        <table class="table">
          <thead><tr><th>Khách hàng</th><th>Kênh</th><th>Tuyến</th><th>Địa chỉ</th><th>Trạng thái</th></tr></thead>
          <tbody>${rows.map((c) => `
            <tr class="clickable" data-cust="${ui.esc(c.id)}" tabindex="0">
              <td><span class="strong">${ui.esc(c.name)}</span><div class="cell-sub">${ui.esc(c.id)}${c.phone ? ` · ${ui.esc(c.phone)}` : ''}</div></td>
              <td>${ui.esc(DATA.channels[c.channel])}</td>
              <td>${c.route >= 0 ? `<span class="tag">${ui.esc(DATA.routes[c.route].name)}</span>` : '<span class="cell-sub">[Chưa xếp tuyến]</span>'}</td>
              <td class="st-addr">${ui.esc(c.address)}</td>
              <td>${c.active ? ui.badge('Đang cộng tác', 'ok') : ui.badge('Ngừng cộng tác', 'neutral')}</td>
            </tr>`).join('')}</tbody>
        </table>
      </div>
      <ul class="st-cards st-mobile">${rows.map((c) => `
        <li><button class="st-card" data-cust="${ui.esc(c.id)}">
          <span class="strong">${ui.esc(c.name)}</span>
          <span class="cell-sub">${ui.esc(c.id)} · ${ui.esc(DATA.channels[c.channel])}${c.route >= 0 ? ` · ${ui.esc(DATA.routes[c.route].name)}` : ''}</span>
          <span class="cell-sub">${ui.esc(c.address)}</span>
          ${c.active ? '' : ui.badge('Ngừng cộng tác', 'neutral')}
        </button></li>`).join('')}</ul>
      ${pages > 1 ? `
        <div class="pager">
          <button class="btn btn-sm" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''}>${ui.icon('chevron-left')}Trước</button>
          <span class="cell-sub">Trang ${state.page}/${pages}</span>
          <button class="btn btn-sm" data-page="${state.page + 1}" ${state.page === pages ? 'disabled' : ''}>Sau${ui.icon('chevron-right')}</button>
        </div>` : ''}`;
  }

  function renderDetail(root) {
    const node = TREE.index.get(state.sel) || TREE.index.get('all');
    const isRep = node.rep !== undefined;
    let note = '';
    if (isRep && node.rep >= 0) {
      const others = [...TREE.repAreas.get(node.rep).entries()].filter(([a]) => a !== node.area);
      if (others.length) {
        note = `<div class="note">${ui.icon('info')}<span>NVKD này cũng phụ trách khách ở ${others.map(([a, cnt]) =>
          `<button class="st-link" data-select="p:${a}:${node.rep}">${ui.esc(DATA.areas[a].name)} (${n(cnt)} KH)</button>`).join(', ')}.
          Danh sách dưới đây chỉ gồm khách thuộc ${ui.esc(DATA.areas[node.area].name)}.</span></div>`;
      }
    }
    const title = node.key === 'all' ? 'Toàn công ty' : node.name;
    const level = node.key === 'all' ? 'Cây tổ chức' : isRep ? `Nhân viên kinh doanh${node.code ? ` · Mã ${ui.esc(node.code)}` : ''}`
      : node.areas ? 'Miền' : `Khu vực · ${ui.esc(DATA.regions[node.region].name)}`;

    root.querySelector('#st-detail').innerHTML = `
      ${crumbs(node)}
      <div class="st-title">
        <div class="avatar st-avatar">${isRep ? ui.esc(ui.initials(node.name)) : ui.icon(node.key === 'all' ? 'building-2' : node.areas ? 'globe-2' : 'map-pinned')}</div>
        <div><h2>${ui.esc(title)}</h2><p class="muted">${level}</p></div>
      </div>
      ${note}
      ${kpis(stats(node.customers), isRep)}
      <section class="panel">${isRep ? customerTable(node) : childTable(node)}</section>`;
    ui.refreshIcons();
  }

  function select(root, key) {
    state.sel = key;
    state.custQ = '';
    state.page = 1;
    const node = TREE.index.get(key);
    if (node && node.region !== undefined) state.open.add(`r:${node.region}`);
    if (node && node.area !== undefined && node.rep !== undefined) state.open.add(`a:${node.area}`);
    renderTree(root);
    renderDetail(root);
    const current = root.querySelector('#st-tree .is-selected');
    if (current) current.scrollIntoView({ block: 'nearest' });
    if (window.matchMedia('(max-width: 1023px)').matches) root.querySelector('#st-detail').scrollIntoView({ behavior: 'smooth' });
  }

  // ── Màn hình ────────────────────────────────────────────────
  function render(el) {
    DATA = DMS.customerData && DMS.customerData.load();
    if (!DATA) {
      el.innerHTML = `<div class="note err">Chưa có dữ liệu khách hàng. Chạy <code>python tools/import_dm_kh.py</code>.</div>`;
      return;
    }
    TREE = TREE || buildTree();
    if (!TREE.index.has(state.sel)) state.sel = 'all';

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Nhân viên kinh doanh</h1>
          <p class="muted">Cây tổ chức Miền → Khu vực → NVKD và khách hàng mỗi NVKD phụ trách.</p>
        </div>
      </div>
      <div class="st-layout">
        <section class="panel st-side">
          <div class="panel-head"><div><h2>Cây tổ chức</h2><p class="muted" id="st-tree-sub"></p></div></div>
          <div class="st-search">
            <div class="input-icon">
              ${ui.icon('search')}
              <label class="sr-only" for="st-q">Tìm NVKD, khu vực</label>
              <input id="st-q" class="input" type="search" placeholder="Tìm NVKD, mã NV, khu vực…" value="${ui.esc(state.q)}" autocomplete="off">
            </div>
          </div>
          <div class="st-tree" id="st-tree" role="tree" aria-label="Cây tổ chức"></div>
        </section>
        <div class="st-detail" id="st-detail"></div>
      </div>`;
    renderTree(el);
    renderDetail(el);

    let tq; let cq;
    el.addEventListener('input', (e) => {
      if (e.target.id === 'st-q') {
        clearTimeout(tq);
        tq = setTimeout(() => { state.q = e.target.value; renderTree(el); }, 150);
      } else if (e.target.id === 'st-cust-q') {
        clearTimeout(cq);
        cq = setTimeout(() => {
          state.custQ = e.target.value;
          state.page = 1;
          renderDetail(el);
          const input = el.querySelector('#st-cust-q');
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }, 200);
      }
    });

    el.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      if (t('[data-toggle]')) {
        const k = t('[data-toggle]').dataset.toggle;
        if (state.open.has(k)) state.open.delete(k); else state.open.add(k);
        renderTree(el);
      } else if (t('[data-select]')) {
        const k = t('[data-select]').dataset.select;
        if (k.startsWith('r:') || k.startsWith('a:')) state.open.add(k);
        select(el, k);
      } else if (t('[data-cust]')) {
        DMS.customerData.openDetail(t('[data-cust]').dataset.cust);
      } else if (t('[data-page]')) {
        state.page = +t('[data-page]').dataset.page;
        renderDetail(el);
        el.querySelector('#st-detail').scrollIntoView({ behavior: 'smooth' });
      }
    });

    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const row = e.target.closest('tr[data-select], tr[data-cust]');
      if (row) row.click();
    });
  }

  router.register('/nhan-vien', {
    title: 'Nhân viên KD',
    icon: 'users',
    roles: ['admin', 'gdkv'],
    render,
  });
})();
