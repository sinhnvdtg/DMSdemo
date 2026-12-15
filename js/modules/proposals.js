/* ============================================================
   Chức năng: Đề xuất khách hàng (#/de-xuat) — GĐKV, Admin
   Đề xuất NVKD ghi nhận tại điểm bán. Quy trình:
   Mới → Đang xử lý → Đã phản hồi (NVKD thấy câu trả lời) → Đã đóng.
   Quá số ngày xử lý (Danh mục → Cài đặt) mà chưa phản hồi: báo trễ hạn.
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const K = DMS.reviewKit;
  const n = (x) => x.toLocaleString('vi-VN');
  const S = K.PROPOSAL_STATUS;

  const state = { region: '', area: '', repIdx: '', from: '', to: '', status: 'open', type: '' };

  function all() {
    const out = [];
    DMS.visits.all().filter((v) => v.status === 'done' && K.matches(state, v)).forEach((v) => {
      (v.proposals || []).forEach((p) => out.push({ v, p, st: p.status || 'new' }));
    });
    return out.sort((a, b) => b.p.at.localeCompare(a.p.at));
  }

  function ageDays(p) { return Math.floor((Date.now() - new Date(p.at)) / 864e5); }
  function overdue(x) {
    return (x.st === 'new' || x.st === 'doing') && ageDays(x.p) >= DMS.catalog.get().settings.proposalDays;
  }

  function typeName(id) {
    const c = DMS.catalog.get();
    return (c.proposals.find((t) => t.id === id) || {}).name || 'Đề xuất';
  }

  function render(el) {
    const list0 = all().filter((x) => !state.type || x.p.typeId === state.type);
    const groups = {
      open: list0.filter((x) => x.st === 'new' || x.st === 'doing'),
      overdue: list0.filter(overdue),
      answered: list0.filter((x) => x.st === 'answered'),
      closed: list0.filter((x) => x.st === 'closed'),
      all: list0,
    };
    const list = groups[state.status];
    const cat = DMS.catalog.get();

    el.querySelector('#px-filters').innerHTML = `${K.filterHtml(state, DMS.visits.all().filter((v) => v.status === 'done'))}
      <label class="field"><span class="field-label">Loại đề xuất</span><select class="input" data-type>
        <option value="">Tất cả loại</option>${cat.proposals.map((t) => `<option value="${t.id}" ${t.id === state.type ? 'selected' : ''}>${ui.esc(t.name)}</option>`).join('')}</select></label>`;
    el.querySelectorAll('[data-status]').forEach((b) => {
      b.classList.toggle('active', b.dataset.status === state.status);
      b.querySelector('.mo-n').textContent = n(groups[b.dataset.status].length);
    });

    el.querySelector('#px-list').innerHTML = list.length ? `<ul class="px-list">${list.map((x) => {
      const i = K.info(x.v);
      const st = S[x.st];
      return `
        <li><button class="px-card ${overdue(x) ? 'is-late' : ''}" data-open="${ui.esc(x.v.id)}|${ui.esc(x.p.id)}">
          <div class="px-top">
            <span class="tag">${ui.esc(typeName(x.p.typeId))}</span>
            ${ui.badge(st.label, st.kind)}
            ${overdue(x) ? ui.badge(`Trễ hạn ${ageDays(x.p)} ngày`, 'err') : ''}
            <span class="cell-sub px-date">${K.fmtDateTime(x.p.at)}</span>
          </div>
          <p class="px-note">${ui.esc(x.p.note)}</p>
          <span class="cell-sub">${ui.esc(i.c ? i.c.name : x.v.customerId)} (${ui.esc(x.v.customerId)}) · NVKD ${ui.esc(i.repName)} · ${ui.esc(i.areaName)}${x.p.photos.length ? ` · ${x.p.photos.length} ảnh` : ''}</span>
          ${x.p.response ? `<span class="px-resp">${ui.icon('reply')}<span>${ui.esc(x.p.response)}</span></span>` : ''}
        </button></li>`;
    }).join('')}</ul>`
      : `<div class="empty">${ui.icon('inbox')}<h2>Không có đề xuất</h2><p class="muted">Đề xuất NVKD ghi nhận khi thăm điểm bán sẽ hiện ở đây.</p></div>`;
    ui.refreshIcons();
  }

  function openProposal(el, visitId, propId) {
    const overlay = document.createElement('div');
    overlay.className = 'sheet-overlay';
    document.body.appendChild(overlay);
    let draft = null;

    function get() {
      const v = DMS.visits.get(visitId);
      return { v, p: v.proposals.find((x) => x.id === propId) };
    }

    function update(status, response) {
      const { v, p } = get();
      const by = DMS.session.user().name;
      const at = new Date().toISOString();
      p.history = p.history || [];
      p.history.push({ at, by, status, note: response || '' });
      p.status = status;
      if (response != null) { p.response = response; p.respondedAt = at; p.respondedBy = by; }
      DMS.visits.save(v);
      DMS.audit.log('proposal.update', { visitId, proposalId: propId, status });
    }

    function draw() {
      const { v, p } = get();
      const i = K.info(v);
      const st = p.status || 'new';
      draft = draft == null ? (p.response || '') : draft;
      overlay.innerHTML = `
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="px-title">
          <div class="sheet-head">
            <div class="stack" style="gap:6px;min-width:0">
              <span class="label">${ui.esc(typeName(p.typeId))} · ${K.fmtDateTime(p.at)}</span>
              <h2 id="px-title">${ui.esc(i.c ? i.c.name : v.customerId)}</h2>
              <div class="row" style="flex-wrap:wrap">${ui.badge(S[st].label, S[st].kind)}${overdue({ st, p }) ? ui.badge(`Trễ hạn ${ageDays(p)} ngày`, 'err') : ''}</div>
            </div>
            <button class="btn btn-icon btn-ghost" data-close aria-label="Đóng">${ui.icon('x')}</button>
          </div>
          <div class="sheet-body">
            <section class="sheet-section">
              <h3>Nội dung khách đề xuất</h3>
              <p class="px-content">${ui.esc(p.note)}</p>
              ${p.photos.length ? `<div class="mo-grid">${p.photos.map((id, k) => `<button class="mo-photo" data-photo-i="${k}"><img data-photo="${ui.esc(id)}" alt="Ảnh kèm đề xuất"></button>`).join('')}</div>` : ''}
              <div class="kv"><span class="label">Khách hàng</span><span>${ui.esc(v.customerId)} · ${ui.esc(i.c ? i.c.address : '')}</span></div>
              <div class="kv"><span class="label">NVKD ghi nhận</span><span>${ui.esc(i.repName)} (${ui.esc(v.rep)})</span></div>
            </section>
            <section class="sheet-section">
              <h3>Phản hồi cho NVKD và khách hàng</h3>
              <textarea class="input px-reply" rows="4" id="px-reply" placeholder="Nội dung trả lời, hướng xử lý, thời hạn…" ${st === 'closed' ? 'disabled' : ''}>${ui.esc(draft)}</textarea>
              ${p.respondedAt ? `<p class="cell-sub">Phản hồi gần nhất: ${ui.esc(p.respondedBy)}, ${K.fmtDateTime(p.respondedAt)}</p>` : ''}
            </section>
            ${(p.history || []).length ? `
              <section class="sheet-section"><h3>Lịch sử xử lý</h3>
                <ol class="px-history">${p.history.map((h) => `<li><span class="strong">${ui.esc(S[h.status].label)}</span>
                  <span class="cell-sub">${ui.esc(h.by)} · ${K.fmtDateTime(h.at)}</span>${h.note ? `<span>${ui.esc(h.note)}</span>` : ''}</li>`).join('')}</ol>
              </section>` : ''}
          </div>
          <div class="dm-sheet-foot">
            <div class="row">
              ${st === 'new' ? '<button class="btn" data-act="doing">Nhận xử lý</button>' : ''}
              ${st !== 'closed' ? '<button class="btn btn-ghost" data-act="closed">Đóng đề xuất</button>' : '<button class="btn" data-act="doing">Mở lại</button>'}
            </div>
            ${st !== 'closed' ? `<button class="btn btn-primary" data-act="answered">${p.response ? 'Cập nhật phản hồi' : 'Gửi phản hồi'}</button>` : ''}
          </div>
        </div>`;
      ui.refreshIcons();
      DMS.photos.hydrate(overlay);
    }

    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); render(el); };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.lb-overlay')) close(); };
    document.addEventListener('keydown', onKey);
    overlay.addEventListener('input', (e) => { if (e.target.id === 'px-reply') draft = e.target.value; });
    overlay.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      if (e.target === overlay || t('[data-close]')) { close(); return; }
      if (t('[data-photo-i]')) {
        const { v, p } = get();
        K.lightbox(p.photos.map((id) => ({ visitId: v.id, photoId: id, label: 'Ảnh kèm đề xuất', sub: typeName(p.typeId) })), +t('[data-photo-i]').dataset.photoI, null, { canRate: false });
        return;
      }
      const act = t('[data-act]') && t('[data-act]').dataset.act;
      if (!act) return;
      if (act === 'answered') {
        if (!draft.trim()) { ui.toast('Hãy nhập nội dung phản hồi.', 'warn'); return; }
        update('answered', draft.trim());
        ui.toast('Đã gửi phản hồi. NVKD sẽ thấy trong Thông báo và lượt thăm.', 'ok');
        close();
      } else if (act === 'doing') {
        update('doing', null);
        draw();
      } else if (act === 'closed') {
        update('closed', draft.trim() && draft.trim() !== (get().p.response || '') ? draft.trim() : null);
        ui.toast('Đã đóng đề xuất', 'ok');
        close();
      }
    });
    draw();
  }

  function screen(el) {
    if (!DMS.customerData.load()) { el.innerHTML = '<div class="note err">Chưa có dữ liệu khách hàng.</div>'; return; }
    el.innerHTML = `
      <div class="page-head"><div><h1>Đề xuất khách hàng</h1>
        <p class="muted">Đề xuất NVKD ghi nhận tại điểm bán. Phản hồi để NVKD trả lời lại khách hàng.</p></div></div>
      <section class="panel"><div class="mo-filters" id="px-filters"></div></section>
      <div class="view-tabs" role="tablist" aria-label="Trạng thái">
        <button class="view-tab" role="tab" data-status="open">${ui.icon('inbox')}<span>Cần xử lý</span><span class="mo-n tag"></span></button>
        <button class="view-tab" role="tab" data-status="overdue">${ui.icon('alarm-clock')}<span>Trễ hạn</span><span class="mo-n tag"></span></button>
        <button class="view-tab" role="tab" data-status="answered">${ui.icon('reply')}<span>Đã phản hồi</span><span class="mo-n tag"></span></button>
        <button class="view-tab" role="tab" data-status="closed">${ui.icon('archive')}<span>Đã đóng</span><span class="mo-n tag"></span></button>
        <button class="view-tab" role="tab" data-status="all">${ui.icon('list')}<span>Tất cả</span><span class="mo-n tag"></span></button>
      </div>
      <section class="panel" id="px-list"></section>`;
    render(el);

    el.addEventListener('change', (e) => {
      if (K.onFilterChange(state, e.target)) render(el);
      else if (e.target.dataset.type !== undefined) { state.type = e.target.value; render(el); }
    });
    el.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      if (t('[data-status]')) { state.status = t('[data-status]').dataset.status; render(el); }
      else if (t('[data-open]')) { const [vid, pid] = t('[data-open]').dataset.open.split('|'); openProposal(el, vid, pid); }
    });
  }

  router.register('/de-xuat', {
    title: 'Đề xuất khách hàng',
    icon: 'message-square-text',
    roles: ['admin', 'gdkv'],
    render: screen,
  });
})();
