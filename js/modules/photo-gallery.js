/* ============================================================
   Chức năng: Xem ảnh (#/xem-anh) — Admin, GĐKV, NVKD
   Xem nhanh ảnh NVKD chụp tại điểm bán, theo ngày.
   Bộ lọc liên kết Miền → Khu vực → NVKD → Khách hàng (+ khoảng ngày, loại ảnh).
   Phân quyền: Admin toàn bộ; GĐKV khu vực của mình; NVKD ảnh của chính mình
   (theo DMS.session.inScopeVisit, áp trong reviewKit.filterHtml/matches).
   Chỉ xem: chấm ảnh ở màn hình Duyệt ảnh.
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const K = DMS.reviewKit;
  const n = (x) => x.toLocaleString('vi-VN');
  const DAYS_PER_PAGE = 7;
  const WEEKDAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const GROUPS = { '': 'Tất cả loại ảnh', storefront: 'Mặt tiền (check-in)', task: 'Công việc', intel: 'Thông tin thị trường', proposal: 'Đề xuất' };

  const pad = (x) => String(x).padStart(2, '0');
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function defaultRange() {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 29);
    return { from: dayKey(from), to: dayKey(to) };
  }

  const state = { region: '', area: '', repIdx: '', cust: '', group: '', ...defaultRange(), shownDays: DAYS_PER_PAGE };
  let ITEMS = []; // ảnh đang hiển thị, theo đúng thứ tự trên trang (cho khung xem lớn)

  const fmtDay = (k) => { const [y, m, d] = k.split('-').map(Number); const dt = new Date(y, m - 1, d); return `${WEEKDAY[dt.getDay()]}, ${pad(d)}/${pad(m)}/${y}`; };
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

  /** Lượt thăm có ảnh, trong phạm vi người đăng nhập và bộ lọc (chưa lọc khách hàng). */
  function baseVisits() {
    return DMS.visits.all().filter((v) => v.checkIn && K.matches(state, v));
  }

  function photosFor(v) {
    return K.photosOf(v).filter((p) => !state.group || p.group === state.group);
  }

  function render(el) {
    const scoped = DMS.visits.all().filter((v) => v.checkIn);
    const base = baseVisits();

    // Khách hàng: chỉ khách có ảnh trong phạm vi lọc, kèm số ảnh
    const custCount = new Map();
    base.forEach((v) => {
      const k = photosFor(v).length;
      if (k) custCount.set(v.customerId, (custCount.get(v.customerId) || 0) + k);
    });
    if (state.cust && !custCount.has(state.cust)) state.cust = '';
    const D = DMS.customerData.loadAll();
    const custOpts = [...custCount.entries()]
      .map(([id, k]) => ({ id, k, name: (D.index.get(id) || {}).name || id }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
      .map((c) => `<option value="${ui.esc(c.id)}" ${c.id === state.cust ? 'selected' : ''}>${ui.esc(c.name)} (${ui.esc(c.id)}) · ${n(c.k)} ảnh</option>`).join('');

    // NVKD chỉ có ảnh của chính mình: không cần chọn Miền / Khu vực / NVKD
    const isRep = DMS.session.user().role === 'nvkd';
    el.querySelector('#ga-filters').innerHTML = `${isRep ? '' : K.filterHtml(state, scoped)}
      <label class="field ga-cust"><span class="field-label">Khách hàng</span>
        <select class="input" data-cust ${custCount.size ? '' : 'disabled'}><option value="">Tất cả khách hàng (${n(custCount.size)})</option>${custOpts}</select></label>
      <label class="field"><span class="field-label">Loại ảnh</span><select class="input" data-group>
        ${Object.entries(GROUPS).map(([k, v]) => `<option value="${k}" ${k === state.group ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field"><span class="field-label">Từ ngày</span><input class="input" type="date" data-date="from" value="${state.from}"></label>
      <label class="field"><span class="field-label">Đến ngày</span><input class="input" type="date" data-date="to" value="${state.to}"></label>`;

    // Lượt thăm có ảnh, nhóm theo ngày
    const visits = base.filter((v) => (!state.cust || v.customerId === state.cust) && photosFor(v).length)
      .sort((a, b) => b.checkIn.at.localeCompare(a.checkIn.at));
    const byDay = new Map();
    visits.forEach((v) => { if (!byDay.has(v.date)) byDay.set(v.date, []); byDay.get(v.date).push(v); });
    const days = [...byDay.keys()].sort().reverse();
    const shown = days.slice(0, state.shownDays);
    const totalPhotos = visits.reduce((s, v) => s + photosFor(v).length, 0);

    el.querySelector('#ga-summary').innerHTML = visits.length
      ? `<span><span class="strong">${n(totalPhotos)}</span> ảnh</span><span><span class="strong">${n(visits.length)}</span> lượt thăm</span>
         <span><span class="strong">${n(new Set(visits.map((v) => v.customerId)).size)}</span> khách hàng</span><span><span class="strong">${n(days.length)}</span> ngày</span>`
      : '';

    ITEMS = [];
    const body = shown.map((day) => {
      const list = byDay.get(day);
      const count = list.reduce((s, v) => s + photosFor(v).length, 0);
      return `
        <section class="panel ga-day">
          <div class="ga-day-head"><h2>${fmtDay(day)}</h2><span class="cell-sub">${n(count)} ảnh · ${n(list.length)} lượt thăm</span></div>
          ${list.map((v) => {
            const i = K.info(v);
            const flags = (v.flags || []).filter((f) => f.level === 'err');
            const ps = photosFor(v);
            return `
              <div class="ga-visit">
                <div class="ga-visit-head">
                  <div class="ga-visit-title">
                    <span class="strong">${ui.esc(i.c ? i.c.name : v.customerId)}</span>
                    <span class="cell-sub">${ui.esc(v.customerId)} · NVKD ${ui.esc(i.repName)} · ${fmtTime(v.checkIn.at)}${v.status === 'done' ? ` – ${v.autoClosed ? 'quên check-out' : fmtTime(v.checkOut.at)}` : ' · đang thăm'}</span>
                  </div>
                  <div class="ga-visit-flags">${flags.map((f) => ui.badge(f.text, 'err')).join('')}</div>
                </div>
                <div class="ga-grid">${ps.map((p) => {
                  const idx = ITEMS.push({ visitId: v.id, photoId: p.id, label: p.label, sub: `${i.c ? i.c.name : v.customerId} · ${i.repName} · ${fmtDay(day)} ${fmtTime(v.checkIn.at)}` }) - 1;
                  return `
                    <button class="ga-photo ${p.review && !p.review.ok ? 'is-bad' : ''}" data-idx="${idx}" aria-label="Xem lớn: ${ui.esc(p.label)}">
                      <img data-photo="${ui.esc(p.id)}" alt="${ui.esc(p.label)}" loading="lazy">
                      <span class="ga-photo-label">${ui.esc(p.label)}</span>
                      ${p.review ? `<span class="ga-photo-state">${K.photoBadge(p.review)}</span>` : ''}
                    </button>`;
                }).join('')}</div>
              </div>`;
          }).join('')}
        </section>`;
    }).join('');

    const role = DMS.session.user().role;
    el.querySelector('#ga-list').innerHTML = shown.length
      ? `${body}${days.length > shown.length ? `<div class="ga-more"><button class="btn" data-more>${ui.icon('chevrons-down')}Xem thêm ${n(Math.min(DAYS_PER_PAGE, days.length - shown.length))} ngày (còn ${n(days.length - shown.length)} ngày)</button></div>` : ''}`
      : `<section class="panel empty">${ui.icon('image-off')}<h2>Không có ảnh</h2>
          <p class="muted">${scoped.length ? 'Thử đổi bộ lọc hoặc mở rộng khoảng ngày.'
            : role === 'nvkd' ? 'Ảnh bạn chụp khi thăm điểm bán sẽ hiện ở đây.' : 'Khi NVKD chụp ảnh tại điểm bán, ảnh hiện ở đây.'}</p></section>`;
    ui.refreshIcons();
    DMS.photos.hydrate(el.querySelector('#ga-list'));
  }

  function screen(el) {
    if (!DMS.customerData.load()) { el.innerHTML = '<div class="note err">Chưa có dữ liệu khách hàng.</div>'; return; }
    el.innerHTML = `
      <div class="page-head"><div><h1>Xem ảnh</h1>
        <p class="muted">Ảnh NVKD chụp tại điểm bán, theo ngày. Bấm ảnh để xem lớn, dùng ← → để chuyển ảnh.</p></div></div>
      <section class="panel"><div class="mo-filters ga-filters" id="ga-filters"></div><div class="ga-summary" id="ga-summary"></div></section>
      <div class="ga-list" id="ga-list"></div>`;
    render(el);

    el.addEventListener('change', (e) => {
      const t = e.target;
      if (K.onFilterChange(state, t)) state.cust = '';
      else if (t.dataset.cust !== undefined) state.cust = t.value;
      else if (t.dataset.group !== undefined) state.group = t.value;
      else if (t.dataset.date) state[t.dataset.date] = t.value;
      else return;
      state.shownDays = DAYS_PER_PAGE;
      render(el);
    });
    el.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      if (t('[data-idx]')) K.lightbox(ITEMS, +t('[data-idx]').dataset.idx, null, { canRate: false });
      else if (t('[data-more]')) { state.shownDays += DAYS_PER_PAGE; render(el); }
    });
  }

  router.register('/xem-anh', {
    title: 'Xem ảnh',
    icon: 'image',
    roles: ['admin', 'gdkv', 'nvkd'],
    render: screen,
  });
})();
