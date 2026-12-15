/* ============================================================
   Chức năng: Duyệt ảnh (#/duyet-anh) — GĐKV, Admin
   Lưới ảnh của mọi lượt thăm; chấm Đạt / Không đạt kèm lý do.
   Chấm nhanh: bấm ảnh mở khung lớn, phím 1 = Đạt, 2 = Không đạt,
   ← → chuyển ảnh. Chọn nhiều ảnh để chấm Đạt hàng loạt.
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const K = DMS.reviewKit;
  const n = (x) => x.toLocaleString('vi-VN');
  const PAGE = 48;

  const GROUPS = { '': 'Tất cả loại ảnh', storefront: 'Mặt tiền (check-in)', task: 'Công việc', intel: 'Thông tin thị trường', proposal: 'Đề xuất' };
  const state = { region: '', area: '', repIdx: '', ...K.defaultRange(), status: 'pending', group: '', page: 1, selected: new Set() };

  function items() {
    const out = [];
    DMS.visits.all().filter((v) => v.status === 'done' && K.matches(state, v)).forEach((v) => {
      const i = K.info(v);
      K.photosOf(v).forEach((p) => out.push({
        visitId: v.id, photoId: p.id, label: p.label, group: p.group, review: p.review, dup: p.dup,
        at: v.checkIn.at, sub: `${i.c ? i.c.name : v.customerId} · ${i.repName} · ${K.fmtDateTime(v.checkIn.at)}`,
        custName: i.c ? i.c.name : v.customerId, repName: i.repName,
      }));
    });
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }

  function filtered(all) {
    return all.filter((p) => (!state.group || p.group === state.group)
      && (state.status === 'all' || (state.status === 'pending' ? !p.review : p.review && !p.review.ok)));
  }

  function render(el) {
    const all = items();
    const list = filtered(all);
    const pages = Math.max(1, Math.ceil(list.length / PAGE));
    state.page = Math.min(state.page, pages);
    const rows = list.slice((state.page - 1) * PAGE, state.page * PAGE);
    const visibleIds = new Set(rows.map((p) => p.photoId));
    [...state.selected].forEach((id) => { if (!visibleIds.has(id)) state.selected.delete(id); });

    el.querySelector('#pr-filters').innerHTML = `${K.filterHtml(state, DMS.visits.all().filter((v) => v.status === 'done'))}
      <label class="field"><span class="field-label">Loại ảnh</span><select class="input" data-group>
        ${Object.entries(GROUPS).map(([k, v]) => `<option value="${k}" ${k === state.group ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field"><span class="field-label">Từ ngày</span><input class="input" type="date" data-date="from" value="${state.from}"></label>
      <label class="field"><span class="field-label">Đến ngày</span><input class="input" type="date" data-date="to" value="${state.to}"></label>`;

    const counts = {
      pending: all.filter((p) => (!state.group || p.group === state.group) && !p.review).length,
      bad: all.filter((p) => (!state.group || p.group === state.group) && p.review && !p.review.ok).length,
      all: all.filter((p) => !state.group || p.group === state.group).length,
    };
    el.querySelectorAll('[data-status]').forEach((b) => {
      b.classList.toggle('active', b.dataset.status === state.status);
      b.querySelector('.mo-n').textContent = n(counts[b.dataset.status]);
    });

    const sel = state.selected.size;
    el.querySelector('#pr-list').innerHTML = rows.length ? `
      <div class="panel-head pr-head">
        <div><h2>${n(list.length)} ảnh</h2><p class="muted">Bấm ảnh để xem lớn và chấm. Phím 1 = Đạt, 2 = Không đạt, ← → chuyển ảnh.</p></div>
        ${state.status === 'pending' ? `<div class="row">
          <button class="btn btn-sm" data-select-all>${ui.icon('square-check')}${sel === rows.length ? 'Bỏ chọn' : 'Chọn cả trang'}</button>
          <button class="btn btn-primary" data-bulk-ok ${sel ? '' : 'disabled'}>Đạt ${sel ? n(sel) : ''} ảnh đã chọn</button></div>` : ''}
      </div>
      <div class="pr-grid">${rows.map((p, idx) => `
        <div class="pr-card ${p.review ? (p.review.ok ? 'is-ok' : 'is-bad') : ''} ${state.selected.has(p.photoId) ? 'is-selected' : ''}">
          ${state.status === 'pending' ? `<label class="pr-pick"><input type="checkbox" data-pick="${ui.esc(p.photoId)}" ${state.selected.has(p.photoId) ? 'checked' : ''} aria-label="Chọn ảnh"></label>` : ''}
          <button class="pr-img" data-open="${idx}"><img data-photo="${ui.esc(p.photoId)}" alt="${ui.esc(p.label)}" loading="lazy"></button>
          <div class="pr-meta">
            <span class="strong">${ui.esc(p.label)}</span>
            <span class="cell-sub">${ui.esc(p.custName)}</span>
            <span class="cell-sub">${ui.esc(p.repName)} · ${K.fmtDateTime(p.at)}</span>
            <span class="pr-state">${K.photoBadge(p.review)}${p.dup ? ui.badge('Giống ảnh cũ', 'warn') : ''}</span>
            ${p.review && !p.review.ok ? `<span class="cell-sub pr-reason">${ui.esc(p.review.reason)}</span>` : ''}
          </div>
        </div>`).join('')}</div>
      ${pages > 1 ? `<div class="pager mo-pager">
        <button class="btn btn-sm" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''}>${ui.icon('chevron-left')}Trước</button>
        <span class="cell-sub">Trang ${state.page}/${pages}</span>
        <button class="btn btn-sm" data-page="${state.page + 1}" ${state.page === pages ? 'disabled' : ''}>Sau${ui.icon('chevron-right')}</button></div>` : ''}`
      : `<div class="empty">${ui.icon(state.status === 'pending' ? 'party-popper' : 'image-off')}
          <h2>${state.status === 'pending' ? 'Không còn ảnh chưa chấm' : 'Không có ảnh'}</h2>
          <p class="muted">Thử đổi bộ lọc hoặc khoảng ngày.</p></div>`;
    ui.refreshIcons();
    DMS.photos.hydrate(el.querySelector('#pr-list'));
    el._rows = rows;
  }

  function screen(el) {
    if (!DMS.customerData.load()) { el.innerHTML = '<div class="note err">Chưa có dữ liệu khách hàng.</div>'; return; }
    el.innerHTML = `
      <div class="page-head"><div><h1>Duyệt ảnh</h1>
        <p class="muted">Chấm chất lượng ảnh NVKD chụp tại điểm bán. Ảnh không đạt được báo về NVKD kèm lý do.</p></div></div>
      <section class="panel"><div class="mo-filters pr-filters" id="pr-filters"></div></section>
      <div class="view-tabs" role="tablist" aria-label="Trạng thái ảnh">
        <button class="view-tab" role="tab" data-status="pending">${ui.icon('scan-eye')}<span>Chưa chấm</span><span class="mo-n tag"></span></button>
        <button class="view-tab" role="tab" data-status="bad">${ui.icon('circle-x')}<span>Không đạt</span><span class="mo-n tag"></span></button>
        <button class="view-tab" role="tab" data-status="all">${ui.icon('images')}<span>Tất cả</span><span class="mo-n tag"></span></button>
      </div>
      <section class="panel" id="pr-list"></section>`;
    render(el);

    el.addEventListener('change', (e) => {
      if (K.onFilterChange(state, e.target)) { state.page = 1; render(el); }
      else if (e.target.dataset.date) { state[e.target.dataset.date] = e.target.value; state.page = 1; render(el); }
      else if (e.target.dataset.group !== undefined) { state.group = e.target.value; state.page = 1; render(el); }
      else if (e.target.dataset.pick) {
        if (e.target.checked) state.selected.add(e.target.dataset.pick); else state.selected.delete(e.target.dataset.pick);
        render(el);
      }
    });
    el.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      if (t('[data-status]')) { state.status = t('[data-status]').dataset.status; state.page = 1; state.selected.clear(); render(el); }
      else if (t('[data-page]')) { state.page = +t('[data-page]').dataset.page; render(el); }
      else if (t('[data-open]')) {
        // Danh sách chụp lại tại thời điểm mở: chấm xong ảnh vẫn ở trong khung để xem lại
        K.lightbox(el._rows.map((p) => ({ visitId: p.visitId, photoId: p.photoId, label: p.label, sub: p.sub })), +t('[data-open]').dataset.open, () => {});
        const obs = new MutationObserver(() => { if (!document.querySelector('.lb-overlay')) { obs.disconnect(); render(el); } });
        obs.observe(document.body, { childList: true });
      } else if (t('[data-select-all]')) {
        const ids = el._rows.map((p) => p.photoId);
        if (state.selected.size === ids.length) state.selected.clear(); else ids.forEach((id) => state.selected.add(id));
        render(el);
      } else if (t('[data-bulk-ok]')) {
        const chosen = el._rows.filter((p) => state.selected.has(p.photoId));
        chosen.forEach((p) => K.ratePhoto(p.visitId, p.photoId, { ok: true }));
        ui.toast(`Đã chấm Đạt ${n(chosen.length)} ảnh`, 'ok');
        state.selected.clear();
        render(el);
      }
    });
  }

  router.register('/duyet-anh', {
    title: 'Duyệt ảnh',
    icon: 'images',
    roles: ['admin', 'gdkv'],
    render: screen,
  });
})();
