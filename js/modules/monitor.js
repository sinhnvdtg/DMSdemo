/* ============================================================
   Chức năng: Giám sát thăm viếng (#/giam-sat) — GĐKV, Admin
   Hàng đợi lượt thăm xếp theo rủi ro: lượt có cảnh báo luôn phải
   duyệt, lượt bình thường lấy mẫu ~15%. Mở lượt thăm để xem ảnh,
   chấm ảnh, xem checklist/thông tin thị trường/đề xuất và đánh giá.
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const K = DMS.reviewKit;
  const n = (x) => x.toLocaleString('vi-VN');
  const PAGE = 30;

  const state = { region: '', area: '', repIdx: '', ...K.defaultRange(), tab: 'queue', page: 1 };

  function done() { return DMS.visits.all().filter((v) => v.status === 'done'); }

  function lists() {
    const all = done().filter((v) => K.matches(state, v));
    return {
      all,
      queue: all.filter(K.needsReview),
      reviewed: all.filter((v) => v.review),
    };
  }

  // ── Bảng ────────────────────────────────────────────────────
  function rowHtml(v) {
    const i = K.info(v);
    const photos = K.photosOf(v);
    const unrated = photos.filter((p) => !p.review).length;
    const rejected = photos.filter((p) => p.review && !p.review.ok).length;
    const flags = (v.flags || []).filter((f) => f.level !== 'info');
    return `
      <tr class="clickable" data-visit="${ui.esc(v.id)}" tabindex="0">
        <td>${K.riskBadge(v)}${!v.review && !K.score(v) && K.sampled(v) ? '<div class="cell-sub">Lấy mẫu ngẫu nhiên</div>' : ''}</td>
        <td>${K.fmtDateTime(v.checkIn.at)}<div class="cell-sub ${v.autoClosed ? 'mo-bad' : ''}">${DMS.visits.durationText(v)}</div></td>
        <td><span class="strong">${ui.esc(i.c ? i.c.name : v.customerId)}</span><div class="cell-sub">${ui.esc(v.customerId)} · ${ui.esc(i.areaName)}</div></td>
        <td>${ui.esc(i.repName)}<div class="cell-sub">Mã ${ui.esc(v.rep)}</div></td>
        <td class="mo-flags">${flags.slice(0, 2).map((f) => ui.badge(f.text, f.level)).join('')}${flags.length > 2 ? `<span class="cell-sub">+${flags.length - 2} cảnh báo</span>` : ''}${flags.length ? '' : '<span class="cell-sub">Không có</span>'}</td>
        <td class="num">${n(photos.length)}${unrated ? `<div class="cell-sub">${n(unrated)} chưa chấm</div>` : ''}${rejected ? `<div class="cell-sub mo-bad">${n(rejected)} không đạt</div>` : ''}</td>
        <td>${v.review ? ui.badge(K.RESULTS[v.review.result].label, K.RESULTS[v.review.result].kind) : ui.badge('Chưa duyệt', 'neutral')}</td>
      </tr>`;
  }

  function cardHtml(v) {
    const i = K.info(v);
    const flags = (v.flags || []).filter((f) => f.level !== 'info');
    return `
      <li><button class="mo-card" data-visit="${ui.esc(v.id)}">
        <div class="row mo-card-top">${K.riskBadge(v)}<span class="cell-sub">${K.fmtDateTime(v.checkIn.at)}</span></div>
        <span class="strong">${ui.esc(i.c ? i.c.name : v.customerId)}</span>
        <span class="cell-sub">${ui.esc(i.repName)} · ${DMS.visits.durationText(v)}</span>
        ${flags.length ? `<div class="mo-flags">${flags.map((f) => ui.badge(f.text, f.level)).join('')}</div>` : ''}
        <div>${v.review ? ui.badge(K.RESULTS[v.review.result].label, K.RESULTS[v.review.result].kind) : ui.badge('Chưa duyệt', 'neutral')}</div>
      </button></li>`;
  }

  function render(el) {
    const L = lists();
    const list = (state.tab === 'queue' ? L.queue : state.tab === 'reviewed' ? L.reviewed : L.all)
      .sort((a, b) => K.score(b) - K.score(a) || b.checkIn.at.localeCompare(a.checkIn.at));
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    state.page = Math.min(state.page, pages);
    const rows = list.slice((state.page - 1) * PAGE, state.page * PAGE);

    const photos = L.all.flatMap((v) => K.photosOf(v));
    const rated = photos.filter((p) => p.review);
    const okRate = rated.length ? Math.round((rated.filter((p) => p.review.ok).length / rated.length) * 100) : null;
    const red = L.all.filter((v) => (v.flags || []).some((f) => f.level === 'err')).length;

    el.querySelector('#mo-filters').innerHTML = `${K.filterHtml(state, done())}
      <label class="field"><span class="field-label">Từ ngày</span><input class="input" type="date" data-date="from" value="${state.from}"></label>
      <label class="field"><span class="field-label">Đến ngày</span><input class="input" type="date" data-date="to" value="${state.to}"></label>`;

    el.querySelector('#mo-kpis').innerHTML = [
      ['clipboard-check', 'Lượt thăm', n(L.all.length), `${n(L.reviewed.length)} đã duyệt`],
      ['shield-alert', 'Có cảnh báo đỏ', n(red), L.all.length ? `${Math.round((red / L.all.length) * 100)}% lượt thăm` : '—'],
      ['images', 'Ảnh chưa chấm', n(photos.length - rated.length), `trên ${n(photos.length)} ảnh`],
      ['badge-check', 'Tỷ lệ ảnh đạt', okRate == null ? '—' : `${okRate}%`, `${n(rated.length)} ảnh đã chấm`],
    ].map(([icon, label, value, sub]) => `
      <div class="kpi"><div class="kpi-icon">${ui.icon(icon)}</div>
        <div class="kpi-body"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div></div>`).join('');

    el.querySelectorAll('[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === state.tab);
      b.querySelector('.mo-n').textContent = n((L[b.dataset.tab] || []).length);
    });

    el.querySelector('#mo-list').innerHTML = rows.length ? `
      <div class="table-scroll mo-desktop"><table class="table">
        <thead><tr><th>Rủi ro</th><th>Check-in</th><th>Khách hàng</th><th>NVKD</th><th>Cảnh báo</th><th class="num">Ảnh</th><th>Đánh giá</th></tr></thead>
        <tbody>${rows.map(rowHtml).join('')}</tbody></table></div>
      <ul class="mo-cards mo-mobile">${rows.map(cardHtml).join('')}</ul>
      ${pages > 1 ? `<div class="pager mo-pager">
        <button class="btn btn-sm" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''}>${ui.icon('chevron-left')}Trước</button>
        <span class="cell-sub">Trang ${state.page}/${pages}</span>
        <button class="btn btn-sm" data-page="${state.page + 1}" ${state.page === pages ? 'disabled' : ''}>Sau${ui.icon('chevron-right')}</button></div>` : ''}`
      : `<div class="empty">${ui.icon(state.tab === 'queue' ? 'party-popper' : 'inbox')}
          <h2>${state.tab === 'queue' ? 'Không còn lượt thăm cần duyệt' : 'Chưa có lượt thăm'}</h2>
          <p class="muted">${done().length ? 'Thử đổi bộ lọc hoặc khoảng ngày.' : 'Khi NVKD check-out lượt thăm, dữ liệu hiện ở đây. Admin có thể tạo dữ liệu thử ở Danh mục → Cài đặt kiểm tra.'}</p></div>`;
    ui.refreshIcons();
  }

  // ── Chi tiết lượt thăm ──────────────────────────────────────
  function openVisit(el, id) {
    const overlay = document.createElement('div');
    overlay.className = 'sheet-overlay';
    document.body.appendChild(overlay);
    let draft = null;

    function draw() {
      const v = DMS.visits.get(id);
      const i = K.info(v);
      const cat = DMS.catalog.get();
      const photos = K.photosOf(v);
      const unrated = photos.filter((p) => !p.review).length;
      draft = draft || { result: (v.review || {}).result || (K.score(v) >= 3 ? 'remind' : 'ok'), note: (v.review || {}).note || '' };
      const groups = [['storefront', 'Check-in'], ['task', 'Công việc'], ['intel', 'Thông tin thị trường'], ['proposal', 'Đề xuất']];
      const taskName = (tid) => (cat.tasks.find((t) => t.id === tid) || {}).name || tid;

      overlay.innerHTML = `
        <div class="sheet mo-sheet" role="dialog" aria-modal="true" aria-labelledby="mo-title">
          <div class="sheet-head">
            <div class="stack" style="gap:6px;min-width:0">
              <span class="label">${K.fmtDateTime(v.checkIn.at)} → ${v.autoClosed ? `tự đóng ${K.fmtDateTime(v.checkOut.at)}` : K.fmtDateTime(v.checkOut.at)} · ${DMS.visits.durationText(v)}</span>
              <h2 id="mo-title">${ui.esc(i.c ? i.c.name : v.customerId)}</h2>
              <span class="cell-sub">${ui.esc(v.customerId)} · NVKD ${ui.esc(i.repName)} (${ui.esc(v.rep)}) · ${ui.esc(i.areaName)}${v.planned ? '' : ' · Ngoài kế hoạch'}</span>
            </div>
            <button class="btn btn-icon btn-ghost" data-close aria-label="Đóng">${ui.icon('x')}</button>
          </div>
          <div class="sheet-body">
            <section class="sheet-section">
              <h3>Cảnh báo</h3>
              <div class="mo-flags">${(v.flags || []).length ? v.flags.map((f) => ui.badge(f.text, f.level)).join('') : ui.badge('Không có cảnh báo', 'ok')}</div>
              <p class="cell-sub mo-gps">Check-in GPS ${v.checkIn.lat.toFixed(5)}, ${v.checkIn.lng.toFixed(5)} (sai số ${v.checkIn.acc} m, ${v.checkIn.relocated ? 'đã định vị lại' : `cách tọa độ KH ${DMS.geo.fmtDistance(v.checkIn.dist)}`}) ·
                <a href="https://www.openstreetmap.org/?mlat=${v.checkIn.lat}&mlon=${v.checkIn.lng}#map=17/${v.checkIn.lat}/${v.checkIn.lng}" target="_blank" rel="noopener">Xem bản đồ</a><br>
                ${v.autoClosed ? 'NVKD không check-out, hệ thống tự đóng lúc giờ chốt cuối ngày.' : `Check-out cách check-in ${DMS.geo.fmtDistance(v.checkOut.dist)}`}</p>
            </section>

            <section class="sheet-section">
              <div class="mo-sec-head"><h3>Ảnh (${n(photos.length)})</h3>
                ${unrated ? `<button class="btn btn-sm" data-rate-all>${ui.icon('scan-eye')}Chấm ${n(unrated)} ảnh chưa chấm</button>` : ui.badge('Đã chấm hết', 'ok')}</div>
              ${groups.map(([g, label]) => {
                const ps = photos.filter((p) => p.group === g);
                return ps.length ? `<p class="mo-group">${label}</p><div class="mo-grid">${ps.map((p) => `
                  <button class="mo-photo ${p.review ? (p.review.ok ? 'is-ok' : 'is-bad') : ''}" data-photo-i="${photos.indexOf(p)}">
                    <img data-photo="${ui.esc(p.id)}" alt="${ui.esc(p.label)}">
                    <span class="mo-photo-label">${ui.esc(p.label)}</span>
                    <span class="mo-photo-state">${K.photoBadge(p.review)}${p.dup ? ui.badge('Giống ảnh cũ', 'warn') : ''}</span>
                  </button>`).join('')}</div>` : '';
              }).join('')}
            </section>

            <section class="sheet-section">
              <h3>Công việc</h3>
              ${Object.keys(v.tasks || {}).length ? Object.entries(v.tasks).map(([tid, r]) => `
                <div class="kv"><span class="label">${ui.esc(taskName(tid))}</span><span>${
                  r.done ? 'Đã thực hiện' : r.text ? ui.esc(r.text)
                  : `${(r.photos || []).length + (r.before || []).length + (r.after || []).length} ảnh`}</span></div>`).join('') : '<p class="cell-sub">Không có.</p>'}
            </section>

            ${Object.entries(v.intel || {}).some(([, r]) => (r.note || '').trim()) ? `
              <section class="sheet-section"><h3>Ghi chú thị trường</h3>
                ${Object.entries(v.intel).filter(([, r]) => (r.note || '').trim()).map(([iid, r]) => `
                  <div class="kv"><span class="label">${ui.esc((cat.intel.find((x) => x.id === iid) || {}).name || iid)}</span><span>${ui.esc(r.note)}</span></div>`).join('')}
              </section>` : ''}

            ${(v.proposals || []).length ? `
              <section class="sheet-section"><h3>Đề xuất của khách</h3>
                ${v.proposals.map((p) => {
                  const st = K.PROPOSAL_STATUS[p.status || 'new'];
                  return `<div class="kv"><span class="label">${ui.esc((cat.proposals.find((x) => x.id === p.typeId) || {}).name || 'Đề xuất')}</span>
                    <span>${ui.esc(p.note)} ${ui.badge(st.label, st.kind)}</span></div>`;
                }).join('')}
                <a class="btn btn-sm" href="#/de-xuat">${ui.icon('message-square-text')}Phản hồi ở màn hình Đề xuất khách hàng</a>
              </section>` : ''}

            <section class="sheet-section mo-eval">
              <h3>Đánh giá lượt thăm</h3>
              ${v.review ? `<p class="cell-sub">Đã đánh giá: ${ui.badge(K.RESULTS[v.review.result].label, K.RESULTS[v.review.result].kind)} bởi ${ui.esc(v.review.by)}, ${K.fmtDateTime(v.review.at)}</p>` : ''}
              <div class="mo-results" role="radiogroup" aria-label="Kết quả">
                ${Object.entries(K.RESULTS).map(([k, r]) => `
                  <label class="mo-result ${draft.result === k ? 'is-on' : ''} mo-${r.kind}"><input type="radio" name="mo-result" value="${k}" ${draft.result === k ? 'checked' : ''}>${ui.esc(r.label)}</label>`).join('')}
              </div>
              <label class="field"><span class="field-label">Nhận xét gửi NVKD</span>
                <textarea class="input" rows="3" id="mo-note" placeholder="${draft.result === 'ok' ? 'Không bắt buộc' : 'Nêu rõ điều cần khắc phục'}">${ui.esc(draft.note)}</textarea></label>
              ${unrated ? `<p class="cell-sub">Còn ${n(unrated)} ảnh chưa chấm. Ảnh chưa chấm sẽ được tính là Đạt khi lưu đánh giá.</p>` : ''}
            </section>
          </div>
          <div class="dm-sheet-foot"><span></span>
            <button class="btn btn-primary" data-save-review>${v.review ? 'Cập nhật đánh giá' : 'Lưu đánh giá'}</button></div>
        </div>`;
      ui.refreshIcons();
      DMS.photos.hydrate(overlay);
    }

    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); render(el); };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.lb-overlay')) close(); };
    document.addEventListener('keydown', onKey);

    overlay.addEventListener('change', (e) => {
      if (e.target.name === 'mo-result') { draft.result = e.target.value; draw(); }
    });
    overlay.addEventListener('input', (e) => { if (e.target.id === 'mo-note') draft.note = e.target.value; });
    overlay.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      if (e.target === overlay || t('[data-close]')) { close(); return; }
      const v = DMS.visits.get(id);
      const i = K.info(v);
      const photos = K.photosOf(v);
      const items = photos.map((p) => ({ visitId: v.id, photoId: p.id, label: p.label, sub: `${i.c ? i.c.name : ''} · ${i.repName}` }));
      if (t('[data-photo-i]')) {
        K.lightbox(items, +t('[data-photo-i]').dataset.photoI, draw);
      } else if (t('[data-rate-all]')) {
        const first = photos.findIndex((p) => !p.review);
        K.lightbox(items, Math.max(0, first), draw);
      } else if (t('[data-save-review]')) {
        if (draft.result !== 'ok' && !draft.note.trim()) { ui.toast('Hãy ghi nhận xét để NVKD biết cần khắc phục gì.', 'warn'); return; }
        const fresh = DMS.visits.get(id);
        fresh.photoReviews = fresh.photoReviews || {};
        const by = DMS.session.user().name;
        const at = new Date().toISOString();
        photos.filter((p) => !p.review).forEach((p) => { fresh.photoReviews[p.id] = { ok: true, reason: '', note: '', at, by, auto: true }; });
        fresh.review = { result: draft.result, note: draft.note.trim(), at, by };
        DMS.visits.save(fresh);
        DMS.audit.log('visit.review', { visitId: id, result: draft.result });
        ui.toast('Đã lưu đánh giá lượt thăm', 'ok');
        close();
      }
    });
    draw();
  }

  // ── Màn hình ────────────────────────────────────────────────
  function screen(el) {
    if (!DMS.customerData.load()) { el.innerHTML = '<div class="note err">Chưa có dữ liệu khách hàng.</div>'; return; }
    el.innerHTML = `
      <div class="page-head"><div><h1>Giám sát thăm viếng</h1>
        <p class="muted">Lượt thăm có cảnh báo được xếp lên đầu. Lượt bình thường lấy mẫu ngẫu nhiên khoảng 15% để kiểm tra.</p></div></div>
      <section class="panel"><div class="mo-filters" id="mo-filters"></div></section>
      <div class="kpi-grid" id="mo-kpis"></div>
      <div class="view-tabs" role="tablist" aria-label="Danh sách">
        <button class="view-tab" role="tab" data-tab="queue">${ui.icon('list-todo')}<span>Cần duyệt</span><span class="mo-n tag"></span></button>
        <button class="view-tab" role="tab" data-tab="all">${ui.icon('list')}<span>Tất cả</span><span class="mo-n tag"></span></button>
        <button class="view-tab" role="tab" data-tab="reviewed">${ui.icon('circle-check')}<span>Đã duyệt</span><span class="mo-n tag"></span></button>
      </div>
      <section class="panel" id="mo-list"></section>`;
    render(el);

    el.addEventListener('change', (e) => {
      if (K.onFilterChange(state, e.target)) { state.page = 1; render(el); return; }
      if (e.target.dataset.date) { state[e.target.dataset.date] = e.target.value; state.page = 1; render(el); }
    });
    el.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      if (t('[data-tab]')) { state.tab = t('[data-tab]').dataset.tab; state.page = 1; render(el); }
      else if (t('[data-visit]')) openVisit(el, t('[data-visit]').dataset.visit);
      else if (t('[data-page]')) { state.page = +t('[data-page]').dataset.page; render(el); }
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('tr[data-visit]')) openVisit(el, e.target.dataset.visit);
    });
  }

  router.register('/giam-sat', {
    title: 'Giám sát thăm viếng',
    icon: 'radar',
    roles: ['admin', 'gdkv'],
    render: screen,
  });
})();
