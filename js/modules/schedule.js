/* ============================================================
   Chức năng: Lịch thăm viếng (#/lich)
   GĐKV chọn Miền → Khu vực → NVKD, xem lịch tháng; với mỗi ngày chọn
   Tuyến, bỏ bớt khách của tuyến hoặc bổ sung khách khác do NVKD đó
   quản lý, rồi lưu. Lưu cục bộ (localStorage) + nhật ký thay đổi.
   Dữ liệu khách hàng: DMS.customerData (data/customers.js)
   ============================================================ */
(function () {
  'use strict';

  const { ui, router, store, session } = DMS;
  const n = (x) => x.toLocaleString('vi-VN');
  const EDIT_ROLES = ['admin', 'gdkv'];
  const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  const WEEKDAY_FULL = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  // ── Lưu trữ ─────────────────────────────────────────────────
  // visit-plans: { [mã NVKD]: { 'YYYY-MM-DD': { route, removed[], added[], updatedAt, updatedBy } } }
  // Khách cần thăm = thành viên tuyến − removed + added (tuyến đổi thì lịch vẫn đúng).
  const PLANS_KEY = 'visit-plans';

  function allPlans() { return store.get(PLANS_KEY, {}); }
  function repPlans(repCode) { return allPlans()[repCode] || {}; }

  function savePlan(repCode, date, plan) {
    const plans = allPlans();
    plans[repCode] = plans[repCode] || {};
    if (plan) plans[repCode][date] = plan; else delete plans[repCode][date];
    store.set(PLANS_KEY, plans);
  }

  const audit = (action, detail) => DMS.audit.log(action, detail);

  // ── Ngày tháng (theo giờ máy, không lệch múi giờ) ───────────
  const pad = (x) => String(x).padStart(2, '0');
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtDay = (k) => { const d = parseKey(k); return `${WEEKDAY_FULL[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const fmtTime = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

  // ── Trạng thái màn hình ─────────────────────────────────────
  const today = new Date();
  const state = {
    region: '', area: '', rep: '',
    month: new Date(today.getFullYear(), today.getMonth(), 1),
    day: null,          // 'YYYY-MM-DD' đang mở
    draft: null,        // { route, removed:Set, added:Set } đang sửa
    addQuery: '',
    adding: false,
  };
  let DATA = null;

  // ── Dữ liệu NVKD ────────────────────────────────────────────
  function active() { return DATA.rows.filter((c) => c.active && c.rep >= 0); }

  function repCustomers() {
    return state.rep === '' ? [] : active().filter((c) => String(c.rep) === state.rep);
  }

  function repRoutes() {
    const members = new Map();
    repCustomers().forEach((c) => {
      if (c.route < 0) return;
      if (!members.has(c.route)) members.set(c.route, []);
      members.get(c.route).push(c);
    });
    return [...members.entries()]
      .map(([idx, list]) => ({ idx, ...DATA.routes[idx], members: list.sort((a, b) => a.name.localeCompare(b.name, 'vi')) }))
      .sort((a, b) => a.no - b.no);
  }

  const routeByCode = (code) => repRoutes().find((r) => r.code === code);

  /** Danh sách khách sẽ thăm theo một kế hoạch (đã lưu hoặc nháp). */
  function planCustomers(plan) {
    if (!plan) return [];
    const route = routeByCode(plan.route);
    const removed = new Set(plan.removed);
    const base = route ? route.members.filter((c) => !removed.has(c.id)) : [];
    const extra = [...plan.added].map((id) => DATA.index.get(id)).filter(Boolean);
    return [...base, ...extra];
  }

  // ── Bộ lọc Miền → Khu vực → NVKD ────────────────────────────
  function counts(key) {
    const out = {};
    active().forEach((c) => {
      if (key !== 'region' && state.region !== '' && String(c.region) !== state.region) return;
      if (key === 'rep' && state.area !== '' && String(c.area) !== state.area) return;
      const v = String(c[key]);
      out[v] = (out[v] || 0) + 1;
    });
    return out;
  }

  function select(key, label, allLabel, list) {
    const cnt = counts(key);
    const opts = Object.keys(cnt)
      .map((v) => ({ v, name: list[v].name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }))
      .map(({ v, name }) => `<option value="${v}" ${v === state[key] ? 'selected' : ''}>${ui.esc(name)} (${n(cnt[v])} KH)</option>`)
      .join('');
    return `
      <label class="field">
        <span class="field-label">${label}</span>
        <select class="input" data-filter="${key}">
          <option value="">${allLabel}</option>${opts}
        </select>
      </label>`;
  }

  function renderFilters(root) {
    root.querySelector('#sc-filters').innerHTML = `
      ${select('region', 'Miền', 'Tất cả miền', DATA.regions)}
      ${select('area', 'Khu vực', 'Tất cả khu vực', DATA.areas)}
      ${select('rep', 'Nhân viên kinh doanh', 'Chọn NVKD', DATA.reps)}`;
  }

  // ── Lịch tháng ──────────────────────────────────────────────
  function renderCalendar(root) {
    const box = root.querySelector('#sc-calendar');
    if (state.rep === '') {
      box.innerHTML = `<div class="empty">${ui.icon('calendar-days')}<h2>Chọn nhân viên kinh doanh</h2>
        <p class="muted">Chọn Miền, Khu vực rồi NVKD để xem và lập lịch thăm viếng theo ngày.</p></div>`;
      ui.refreshIcons();
      return;
    }
    const rep = DATA.reps[state.rep];
    const plans = repPlans(rep.code);
    const y = state.month.getFullYear();
    const m = state.month.getMonth();
    const first = new Date(y, m, 1);
    const days = new Date(y, m + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7; // thứ Hai đầu tuần
    const todayKey = dateKey(today);

    let planned = 0;
    let visits = 0;
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<div class="sc-cell sc-pad" aria-hidden="true"></div>');
    for (let d = 1; d <= days; d++) {
      const key = dateKey(new Date(y, m, d));
      const plan = plans[key];
      const list = plan ? planCustomers(plan) : [];
      if (plan) { planned += 1; visits += list.length; }
      const route = plan && routeByCode(plan.route);
      const changed = plan && (plan.removed.length || plan.added.length);
      const weekday = new Date(y, m, d).getDay();
      cells.push(`
        <button class="sc-cell ${key === todayKey ? 'is-today' : ''} ${key === state.day ? 'is-selected' : ''} ${weekday === 0 ? 'is-sunday' : ''} ${plan ? 'has-plan' : ''}"
                data-day="${key}" aria-pressed="${key === state.day}" aria-label="${fmtDay(key)}${plan ? `, ${route ? route.name : 'tuyến cũ'}, ${list.length} khách hàng` : ', chưa có lịch'}">
          <span class="sc-date">${d}</span>
          ${plan ? `
            <span class="tag">${route ? `<span class="sc-tag-word">Tuyến </span><span aria-hidden="true" class="sc-tag-short">T</span>${route.no}` : '[Tuyến cũ]'}</span>
            <span class="sc-count">${n(list.length)} KH${changed ? '<br><span class="sc-edited">Đã chỉnh</span>' : ''}</span>` : ''}
        </button>`);
    }

    box.innerHTML = `
      <div class="panel-head sc-head">
        <div>
          <h2>${ui.esc(rep.name)}</h2>
          <p class="muted">Tháng ${m + 1}/${y} · ${planned} ngày có lịch · ${n(visits)} lượt thăm</p>
        </div>
        <div class="row">
          <button class="btn btn-icon" data-month="-1" aria-label="Tháng trước">${ui.icon('chevron-left')}</button>
          <button class="btn btn-sm" data-month="0">Tháng này</button>
          <button class="btn btn-icon" data-month="1" aria-label="Tháng sau">${ui.icon('chevron-right')}</button>
        </div>
      </div>
      <div class="sc-grid" role="grid">
        ${WEEKDAYS.map((w) => `<div class="sc-weekday">${w}</div>`).join('')}
        ${cells.join('')}
      </div>`;
    ui.refreshIcons();
  }

  // ── Panel ngày ──────────────────────────────────────────────
  function openDay(key) {
    const rep = DATA.reps[state.rep];
    const plan = repPlans(rep.code)[key];
    state.day = key;
    state.adding = false;
    state.addQuery = '';
    state.draft = plan
      ? { route: plan.route, removed: new Set(plan.removed), added: new Set(plan.added) }
      : { route: '', removed: new Set(), added: new Set() };
  }

  function isDirty() {
    if (!state.day || !state.draft) return false;
    const saved = repPlans(DATA.reps[state.rep].code)[state.day];
    const d = state.draft;
    if (!saved) return d.route !== '' || d.added.size > 0;
    const same = (a, b) => a.size === b.length && b.every((x) => a.has(x));
    return saved.route !== d.route || !same(d.removed, saved.removed) || !same(d.added, saved.added);
  }

  function customerRow(c, { checked, action, badge }) {
    return `
      <li class="sc-cust ${checked === false ? 'is-off' : ''}">
        ${action}
        <div class="sc-cust-text">
          <span class="strong">${ui.esc(c.name)}</span>
          <span class="cell-sub">${ui.esc(c.id)} · ${ui.esc(DATA.channels[c.channel])} · ${ui.esc(c.address)}</span>
        </div>
        ${badge || ''}
      </li>`;
  }

  function renderDay(root) {
    const box = root.querySelector('#sc-day');
    if (state.rep === '' || !state.day) {
      box.hidden = state.rep === '';
      box.innerHTML = state.rep === '' ? '' : `<div class="empty">${ui.icon('mouse-pointer-click')}
        <h2>Chọn một ngày</h2><p class="muted">Bấm vào một ngày trên lịch để chọn tuyến và khách hàng sẽ thăm.</p></div>`;
      ui.refreshIcons();
      return;
    }
    box.hidden = false;
    const canEdit = session.can(EDIT_ROLES);
    const rep = DATA.reps[state.rep];
    const saved = repPlans(rep.code)[state.day];
    const routes = repRoutes();
    const d = state.draft;
    const route = routeByCode(d.route);
    const visitList = planCustomers(d);
    const dis = canEdit ? '' : 'disabled';

    const routeOpts = routes.map((r) =>
      `<option value="${ui.esc(r.code)}" ${r.code === d.route ? 'selected' : ''}>${ui.esc(r.name)} (${r.members.length} KH)</option>`).join('');

    // Khách của tuyến: tick để giữ, bỏ tick để loại khỏi ngày này
    const routeList = route ? route.members.map((c) => customerRow(c, {
      checked: !d.removed.has(c.id),
      action: `<input type="checkbox" class="sc-check" data-keep="${ui.esc(c.id)}" ${d.removed.has(c.id) ? '' : 'checked'} ${dis}
                 aria-label="Thăm ${ui.esc(c.name)}">`,
    })).join('') : '';

    const addedList = [...d.added].map((id) => DATA.index.get(id)).filter(Boolean).map((c) => customerRow(c, {
      action: canEdit ? `<button class="btn btn-icon btn-ghost" data-unadd="${ui.esc(c.id)}" aria-label="Bỏ ${ui.esc(c.name)}">${ui.icon('x')}</button>` : '',
      badge: `<span class="tag">${c.route >= 0 ? ui.esc(DATA.routes[c.route].name) : 'Ngoài tuyến'}</span>`,
    })).join('');

    // Ứng viên bổ sung: khách khác của NVKD (cùng khu vực nếu đã chọn khu vực)
    let addBox = '';
    if (state.adding && canEdit) {
      const q = DMS.customerData.fold(state.addQuery.trim());
      const inPlan = new Set(visitList.map((c) => c.id));
      const pool = repCustomers().filter((c) =>
        !inPlan.has(c.id) && (state.area === '' || String(c.area) === state.area) && (!q || c.search.includes(q)));
      addBox = `
        <div class="sc-add">
          <div class="input-icon">
            ${ui.icon('search')}
            <label class="sr-only" for="sc-add-q">Tìm khách hàng để bổ sung</label>
            <input id="sc-add-q" class="input" type="search" placeholder="Tìm khách của NVKD: mã, tên, địa chỉ…" value="${ui.esc(state.addQuery)}" autocomplete="off">
          </div>
          <p class="cell-sub">${n(pool.length)} khách hàng có thể bổ sung${pool.length > 50 ? ' · hiện 50 khách đầu, gõ để tìm' : ''}</p>
          <ul class="sc-list">
            ${pool.slice(0, 50).map((c) => customerRow(c, {
              action: `<button class="btn btn-icon" data-add="${ui.esc(c.id)}" aria-label="Thêm ${ui.esc(c.name)}">${ui.icon('plus')}</button>`,
              badge: `<span class="tag">${c.route >= 0 ? ui.esc(DATA.routes[c.route].name) : 'Ngoài tuyến'}</span>`,
            })).join('') || '<li class="cell-sub sc-none">Không còn khách hàng phù hợp.</li>'}
          </ul>
        </div>`;
    }

    box.innerHTML = `
      <div class="panel-head">
        <div>
          <h2>${fmtDay(state.day)}</h2>
          <p class="muted">${saved
            ? `Đã lưu ${fmtTime(saved.updatedAt)} bởi ${ui.esc(saved.updatedBy)}`
            : 'Chưa có lịch cho ngày này'}${isDirty() ? ' · <span class="sc-dirty">Có thay đổi chưa lưu</span>' : ''}</p>
        </div>
        <button class="btn btn-icon btn-ghost" data-close-day aria-label="Đóng">${ui.icon('x')}</button>
      </div>
      <div class="sc-day-body">
        ${canEdit ? '' : `<div class="note">Bạn chỉ được xem lịch. Giám đốc khu vực hoặc giám sát lập và chỉnh lịch.</div>`}
        <label class="field">
          <span class="field-label">Tuyến đi trong ngày</span>
          <select class="input" id="sc-route" ${dis}>
            <option value="">— Chọn tuyến —</option>${routeOpts}
          </select>
        </label>

        <div class="sc-summary block">
          <div><span class="kpi-label">Sẽ thăm</span><div class="kpi-value">${n(visitList.length)}</div></div>
          <div><span class="kpi-label">Bỏ bớt</span><div class="kpi-value">${n(d.removed.size)}</div></div>
          <div><span class="kpi-label">Bổ sung</span><div class="kpi-value">${n(d.added.size)}</div></div>
        </div>

        ${route ? `
          <section>
            <div class="sc-sec-head">
              <h3>Khách hàng trong ${ui.esc(route.name)}</h3>
              ${canEdit ? `<div class="row">
                <button class="btn btn-sm btn-ghost" data-keep-all>Chọn tất cả</button>
                <button class="btn btn-sm btn-ghost" data-keep-none>Bỏ tất cả</button></div>` : ''}
            </div>
            <ul class="sc-list">${routeList}</ul>
          </section>` : ''}

        ${d.route !== '' || d.added.size ? `
          <section>
            <div class="sc-sec-head">
              <h3>Khách hàng bổ sung</h3>
              ${canEdit ? `<button class="btn btn-sm" data-toggle-add>${ui.icon(state.adding ? 'chevron-up' : 'plus')}${state.adding ? 'Đóng' : 'Thêm khách hàng'}</button>` : ''}
            </div>
            ${addedList ? `<ul class="sc-list">${addedList}</ul>` : `<p class="cell-sub">Chưa bổ sung khách hàng nào.</p>`}
            ${addBox}
          </section>` : ''}
      </div>
      ${canEdit ? `
        <div class="sc-day-foot">
          <button class="btn btn-primary" data-save ${d.route === '' && !d.added.size ? 'disabled' : ''}>Lưu lịch ngày</button>
          <div class="row sc-foot-secondary">
            ${isDirty() ? '<button class="btn" data-revert>Hủy thay đổi</button>' : ''}
            ${saved ? '<button class="btn btn-ghost sc-danger" data-delete>Xóa lịch ngày</button>' : ''}
          </div>
        </div>` : ''}`;
    ui.refreshIcons();
  }

  function renderAll(root) {
    renderFilters(root);
    renderCalendar(root);
    renderDay(root);
  }

  // ── Hành động ───────────────────────────────────────────────
  function save(root) {
    const rep = DATA.reps[state.rep];
    const d = state.draft;
    const plan = {
      route: d.route,
      removed: [...d.removed],
      added: [...d.added],
      updatedAt: new Date().toISOString(),
      updatedBy: session.user().name,
    };
    const existed = !!repPlans(rep.code)[state.day];
    savePlan(rep.code, state.day, plan);
    audit(existed ? 'visit-plan.update' : 'visit-plan.create', {
      rep: rep.code, date: state.day, route: plan.route,
      visits: planCustomers(plan).length, removed: plan.removed, added: plan.added,
    });
    ui.toast(`Đã lưu lịch ${fmtDay(state.day)}: ${planCustomers(plan).length} khách hàng`, 'ok');
    renderCalendar(root);
    renderDay(root);
  }

  function remove(root) {
    const rep = DATA.reps[state.rep];
    if (!window.confirm(`Xóa lịch thăm viếng ${fmtDay(state.day)} của ${rep.name}?`)) return;
    savePlan(rep.code, state.day, null);
    audit('visit-plan.delete', { rep: rep.code, date: state.day });
    ui.toast('Đã xóa lịch ngày', 'ok');
    openDay(state.day);
    renderCalendar(root);
    renderDay(root);
  }

  /** Hỏi trước khi bỏ thay đổi chưa lưu. */
  function confirmLeave() {
    return !isDirty() || window.confirm('Ngày đang mở có thay đổi chưa lưu. Bỏ các thay đổi này?');
  }

  // ── Màn hình ────────────────────────────────────────────────
  function render(el) {
    DATA = DMS.customerData && DMS.customerData.load();
    const u = session.user();
    if (DATA && u.role === 'nvkd' && u.scope.rep >= 0) {
      // NVKD chỉ xem lịch của chính mình
      const mine = DATA.rows.find((c) => c.rep === u.scope.rep);
      state.rep = String(u.scope.rep);
      if (mine) { state.region = String(mine.region); state.area = String(mine.area); }
    }
    if (!DATA) {
      el.innerHTML = `<div class="note err">Chưa có dữ liệu khách hàng. Chạy <code>python tools/import_dm_kh.py</code>.</div>`;
      return;
    }
    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Lịch thăm viếng</h1>
          <p class="muted">Lập lịch theo ngày cho từng NVKD: chọn tuyến, bỏ bớt hoặc bổ sung khách hàng cần thăm.</p>
        </div>
      </div>
      <section class="panel"><div class="sc-filters" id="sc-filters"></div></section>
      <div class="sc-layout">
        <section class="panel" id="sc-calendar"></section>
        <section class="panel sc-day" id="sc-day" hidden></section>
      </div>`;
    renderAll(el);

    el.addEventListener('change', (e) => {
      const key = e.target.dataset.filter;
      if (key) {
        if (!confirmLeave()) { renderFilters(el); return; }
        state[key] = e.target.value;
        if (key === 'region') { state.area = ''; state.rep = ''; }
        if (key === 'area') state.rep = '';
        state.day = null;
        state.draft = null;
        renderAll(el);
        return;
      }
      if (e.target.id === 'sc-route') {
        state.draft.route = e.target.value;
        state.draft.removed.clear(); // tuyến mới: mặc định thăm cả tuyến
        const r = routeByCode(state.draft.route); // khách bổ sung trùng tuyến mới thì bỏ khỏi bổ sung
        if (r) r.members.forEach((c) => state.draft.added.delete(c.id));
        renderDay(el);
      } else if (e.target.dataset.keep) {
        const id = e.target.dataset.keep;
        if (e.target.checked) state.draft.removed.delete(id); else state.draft.removed.add(id);
        renderDay(el);
      }
    });

    let timer;
    el.addEventListener('input', (e) => {
      if (e.target.id !== 'sc-add-q') return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.addQuery = e.target.value;
        renderDay(el);
        const input = el.querySelector('#sc-add-q');
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }, 200);
    });

    el.addEventListener('click', (e) => {
      const t = (sel) => e.target.closest(sel);
      if (t('[data-day]')) {
        const key = t('[data-day]').dataset.day;
        if (key === state.day || !confirmLeave()) return;
        openDay(key);
        renderCalendar(el);
        renderDay(el);
        if (window.matchMedia('(max-width: 1023px)').matches) el.querySelector('#sc-day').scrollIntoView({ behavior: 'smooth' });
      } else if (t('[data-month]')) {
        const step = +t('[data-month]').dataset.month;
        state.month = step === 0
          ? new Date(today.getFullYear(), today.getMonth(), 1)
          : new Date(state.month.getFullYear(), state.month.getMonth() + step, 1);
        renderCalendar(el);
      } else if (t('[data-close-day]')) {
        if (!confirmLeave()) return;
        state.day = null;
        state.draft = null;
        renderCalendar(el);
        renderDay(el);
      } else if (t('[data-keep-all]')) {
        state.draft.removed.clear();
        renderDay(el);
      } else if (t('[data-keep-none]')) {
        const route = routeByCode(state.draft.route);
        if (route) route.members.forEach((c) => state.draft.removed.add(c.id));
        renderDay(el);
      } else if (t('[data-toggle-add]')) {
        state.adding = !state.adding;
        renderDay(el);
        if (state.adding) el.querySelector('#sc-add-q').focus();
      } else if (t('[data-add]')) {
        state.draft.added.add(t('[data-add]').dataset.add);
        renderDay(el);
      } else if (t('[data-unadd]')) {
        state.draft.added.delete(t('[data-unadd]').dataset.unadd);
        renderDay(el);
      } else if (t('[data-save]')) {
        save(el);
      } else if (t('[data-revert]')) {
        openDay(state.day);
        renderDay(el);
      } else if (t('[data-delete]')) {
        remove(el);
      }
    });
  }

  router.register('/lich', {
    title: 'Lịch thăm viếng',
    icon: 'calendar-days',
    roles: ['admin', 'gdkv', 'nvkd'],
    render,
  });
})();
