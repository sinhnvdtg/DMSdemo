/* ============================================================
   DMS.reviewKit — công cụ dùng chung cho màn hình giám sát của
   GĐKV: thông tin lượt thăm, điểm rủi ro, danh sách ảnh,
   bộ lọc Miền → Khu vực → NVKD, khung xem ảnh lớn + chấm ảnh.

   Lưu trong lượt thăm (DMS.visits):
   - photoReviews: { [photoId]: { ok, reason, note, at, by } }
   - review:       { result: 'ok'|'remind'|'bad', note, at, by }
   - proposals[i]: { status: 'new'|'doing'|'answered'|'closed',
                     response, respondedAt, respondedBy, history[] }
   ============================================================ */
window.DMS = window.DMS || {};

DMS.reviewKit = (function () {
  'use strict';

  const { ui } = DMS;
  const n = (x) => x.toLocaleString('vi-VN');

  const REJECT_REASONS = [
    'Ảnh mờ, tối, không rõ',
    'Sai góc, không thấy sản phẩm',
    'Không đúng nội dung yêu cầu',
    'Nghi ảnh cũ hoặc chụp lại màn hình',
    'Ảnh trước/sau không thể hiện việc đã làm',
    'Khác',
  ];

  const RESULTS = {
    ok:     { label: 'Đạt', kind: 'ok' },
    remind: { label: 'Cần nhắc nhở', kind: 'warn' },
    bad:    { label: 'Không đạt', kind: 'err' },
  };

  const PROPOSAL_STATUS = {
    new:      { label: 'Mới', kind: 'info' },
    doing:    { label: 'Đang xử lý', kind: 'warn' },
    answered: { label: 'Đã phản hồi', kind: 'ok' },
    closed:   { label: 'Đã đóng', kind: 'neutral' },
  };

  const data = () => DMS.customerData.load();
  const fmtDateTime = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

  /** Khách, NVKD, khu vực của một lượt thăm. */
  function info(v) {
    const D = data();
    const c = D.index.get(v.customerId);
    const repIdx = D.reps.findIndex((r) => r.code === v.rep);
    return {
      c,
      repIdx,
      repName: repIdx >= 0 ? D.reps[repIdx].name : v.rep,
      region: c ? c.region : -1,
      area: c ? c.area : -1,
      areaName: c ? D.areas[c.area].name : '',
    };
  }

  // ── Rủi ro ─────────────────────────────────────────────────
  function score(v) {
    return (v.flags || []).reduce((s, f) => s + (f.level === 'err' ? 3 : f.level === 'warn' ? 1 : 0), 0);
  }

  function riskBadge(v) {
    const s = score(v);
    if (s >= 3) return ui.badge('Rủi ro cao', 'err');
    if (s >= 1) return ui.badge('Cần chú ý', 'warn');
    return ui.badge('Bình thường', 'ok');
  }

  /** Lượt bình thường: lấy mẫu ngẫu nhiên cố định ~15% để kiểm tra. */
  function sampled(v) {
    let h = 0;
    for (const ch of v.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h % 100 < 15;
  }

  function needsReview(v) {
    return v.status === 'done' && !v.review && (score(v) > 0 || sampled(v));
  }

  // ── Ảnh của lượt thăm ──────────────────────────────────────
  function photosOf(v) {
    const cat = DMS.catalog.get();
    const name = (list, id, fallback) => (list.find((x) => x.id === id) || {}).name || fallback;
    const out = [];
    if (v.checkIn && v.checkIn.photo) out.push({ id: v.checkIn.photo, group: 'storefront', label: v.checkIn.relocated ? 'Mặt tiền (định vị lại)' : 'Mặt tiền' });
    Object.entries(v.tasks || {}).forEach(([tid, rec]) => {
      const tn = name(cat.tasks, tid, 'Công việc');
      (rec.photos || []).forEach((id) => out.push({ id, group: 'task', label: tn }));
      (rec.before || []).forEach((id) => out.push({ id, group: 'task', label: `${tn} — trước` }));
      (rec.after || []).forEach((id) => out.push({ id, group: 'task', label: `${tn} — sau` }));
    });
    Object.entries(v.intel || {}).forEach(([iid, rec]) => {
      (rec.photos || []).forEach((id) => out.push({ id, group: 'intel', label: `Thị trường: ${name(cat.intel, iid, 'Thông tin')}` }));
    });
    (v.proposals || []).forEach((p) => p.photos.forEach((id) => out.push({ id, group: 'proposal', label: `Đề xuất: ${name(cat.proposals, p.typeId, 'Đề xuất')}` })));
    const dup = new Set((v.photoFlags || []).map((f) => f.photo));
    return out.map((p) => ({ ...p, dup: dup.has(p.id), review: (v.photoReviews || {})[p.id] || null }));
  }

  function photoBadge(review) {
    if (!review) return ui.badge('Chưa chấm', 'neutral');
    return review.ok ? ui.badge('Đạt', 'ok') : ui.badge('Không đạt', 'err');
  }

  function ratePhoto(visitId, photoId, { ok, reason = '', note = '' }) {
    const v = DMS.visits.get(visitId);
    if (!v) return null;
    v.photoReviews = v.photoReviews || {};
    v.photoReviews[photoId] = { ok, reason, note, at: new Date().toISOString(), by: DMS.session.user().name };
    DMS.visits.save(v);
    DMS.audit.log('photo.review', { visitId, photoId, ok, reason });
    return v;
  }

  // ── Bộ lọc Miền → Khu vực → NVKD (theo các lượt thăm có sẵn) ─
  function filterHtml(state, visits) {
    const D = data();
    const rows = visits.map((v) => ({ v, ...info(v) })).filter((r) => DMS.session.inScopeVisit(r.v, r.c));
    const count = (key, pred) => {
      const out = {};
      rows.filter(pred).forEach((r) => { const k = String(r[key]); out[k] = (out[k] || 0) + 1; });
      return out;
    };
    const sel = (key, label, all, cnt, nameOf) => `
      <label class="field"><span class="field-label">${label}</span>
        <select class="input" data-rk="${key}">
          <option value="">${all}</option>
          ${Object.keys(cnt).map((k) => ({ k, name: nameOf(k) })).sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }))
            .map(({ k, name }) => `<option value="${k}" ${k === state[key] ? 'selected' : ''}>${ui.esc(name)} (${n(cnt[k])})</option>`).join('')}
        </select></label>`;
    return `
      ${sel('region', 'Miền', 'Tất cả miền', count('region', () => true), (k) => (D.regions[k] || {}).name || '—')}
      ${sel('area', 'Khu vực', 'Tất cả khu vực', count('area', (r) => !state.region || String(r.region) === state.region), (k) => (D.areas[k] || {}).name || '—')}
      ${sel('repIdx', 'Nhân viên kinh doanh', 'Tất cả NVKD', count('repIdx', (r) => (!state.region || String(r.region) === state.region) && (!state.area || String(r.area) === state.area)), (k) => (D.reps[k] || {}).name || '—')}`;
  }

  function matches(state, v) {
    const i = info(v);
    return DMS.session.inScopeVisit(v, i.c)
      && (!state.region || String(i.region) === state.region)
      && (!state.area || String(i.area) === state.area)
      && (!state.repIdx || String(i.repIdx) === state.repIdx)
      && (!state.from || v.date >= state.from)
      && (!state.to || v.date <= state.to);
  }

  /** Xử lý đổi bộ lọc; trả true nếu là ô lọc. Đổi cấp cha xóa cấp con. */
  function onFilterChange(state, target) {
    const key = target.dataset.rk;
    if (!key) return false;
    state[key] = target.value;
    if (key === 'region') { state.area = ''; state.repIdx = ''; }
    if (key === 'area') state.repIdx = '';
    return true;
  }

  // ── Khung xem ảnh lớn + chấm ảnh ───────────────────────────
  /**
   * items: [{ visitId, photoId, label, sub }]; onChange() gọi sau mỗi lần chấm.
   * Phím: ← → chuyển ảnh, 1 = Đạt, 2 = Không đạt, Esc = đóng.
   */
  function lightbox(items, start, onChange, { canRate = true } = {}) {
    let i = start;
    let rejecting = false;
    const overlay = document.createElement('div');
    overlay.className = 'lb-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    document.body.appendChild(overlay);

    function current() {
      const it = items[i];
      const v = DMS.visits.get(it.visitId);
      return { it, v, review: (v && v.photoReviews || {})[it.photoId] || null };
    }

    async function draw() {
      const { it, v, review } = current();
      const dup = (v.photoFlags || []).find((f) => f.photo === it.photoId);
      overlay.setAttribute('aria-label', `Ảnh ${i + 1}/${items.length}: ${it.label}`);
      overlay.innerHTML = `
        <div class="lb-top">
          <div class="lb-title"><span class="strong">${ui.esc(it.label)}</span><span class="lb-sub">${ui.esc(it.sub || '')}</span></div>
          <span class="lb-count">${i + 1}/${items.length}</span>
          <button class="lb-btn" data-lb="close" aria-label="Đóng">${ui.icon('x')}</button>
        </div>
        <div class="lb-stage">
          <button class="lb-nav" data-lb="prev" ${i === 0 ? 'disabled' : ''} aria-label="Ảnh trước">${ui.icon('chevron-left')}</button>
          <img alt="${ui.esc(it.label)}" data-photo="${ui.esc(it.photoId)}">
          <button class="lb-nav" data-lb="next" ${i === items.length - 1 ? 'disabled' : ''} aria-label="Ảnh sau">${ui.icon('chevron-right')}</button>
        </div>
        <div class="lb-bottom">
          <div class="lb-state">
            ${photoBadge(review)}
            ${review && !review.ok ? `<span>${ui.esc(review.reason)}${review.note ? ` · ${ui.esc(review.note)}` : ''}</span>` : ''}
            ${review ? `<span class="lb-sub">${ui.esc(review.by)} · ${fmtDateTime(review.at)}</span>` : ''}
            ${dup ? ui.badge(dup.otherCustomer ? 'Giống ảnh ở khách khác' : 'Giống ảnh lượt trước', dup.otherCustomer ? 'err' : 'warn') : ''}
          </div>
          ${canRate ? (rejecting ? `
            <form class="lb-reject" data-lb-form>
              <select class="input" name="reason" aria-label="Lý do không đạt">${REJECT_REASONS.map((r) => `<option>${ui.esc(r)}</option>`).join('')}</select>
              <input class="input" name="note" placeholder="Ghi chú cho NVKD (không bắt buộc)" autocomplete="off">
              <button class="btn" type="button" data-lb="cancel">Hủy</button>
              <button class="btn lb-bad" type="submit">${ui.icon('circle-x')}Xác nhận không đạt</button>
            </form>` : `
            <div class="lb-actions">
              <button class="btn lb-bad" data-lb="bad">${ui.icon('circle-x')}Không đạt <kbd>2</kbd></button>
              <button class="btn lb-ok" data-lb="ok">${ui.icon('circle-check')}Đạt <kbd>1</kbd></button>
            </div>`) : ''}
        </div>`;
      ui.refreshIcons();
      await DMS.photos.hydrate(overlay);
      const sel = overlay.querySelector('[name=reason]');
      if (sel) sel.focus();
    }

    function go(step) {
      const j = i + step;
      if (j < 0 || j >= items.length) return;
      i = j;
      rejecting = false;
      draw();
    }

    function rate(ok, reason, note) {
      const { it } = current();
      ratePhoto(it.visitId, it.photoId, { ok, reason, note });
      if (onChange) onChange();
      rejecting = false;
      if (i < items.length - 1) go(1); else draw();
    }

    function close() {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
    }

    const onKey = (e) => {
      if (e.target.closest && e.target.closest('input, select, textarea')) {
        if (e.key === 'Escape') { rejecting = false; draw(); }
        return;
      }
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
      else if (canRate && e.key === '1') rate(true);
      else if (canRate && e.key === '2') { rejecting = true; draw(); }
    };
    document.addEventListener('keydown', onKey);

    overlay.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lb]');
      if (!b) { if (e.target === overlay.querySelector('.lb-stage')) close(); return; }
      const a = b.dataset.lb;
      if (a === 'close') close();
      else if (a === 'prev') go(-1);
      else if (a === 'next') go(1);
      else if (a === 'ok') rate(true);
      else if (a === 'bad') { rejecting = true; draw(); }
      else if (a === 'cancel') { rejecting = false; draw(); }
    });
    // Vuốt trái / phải để chuyển ảnh trên điện thoại
    let x0 = null;
    overlay.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    overlay.addEventListener('touchend', (e) => {
      if (x0 == null || !e.target.closest('.lb-stage')) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      x0 = null;
    });
    overlay.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      rate(false, fd.get('reason'), fd.get('note').trim());
    });
    draw();
  }

  /** Mặc định: 7 ngày gần nhất. */
  function defaultRange() {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 6);
    return { from: DMS.visits.dateKey(from), to: DMS.visits.dateKey(to) };
  }

  return {
    REJECT_REASONS, RESULTS, PROPOSAL_STATUS,
    info, score, riskBadge, sampled, needsReview, photosOf, photoBadge, ratePhoto,
    filterHtml, matches, onFilterChange, lightbox, defaultRange, fmtDateTime,
  };
})();
