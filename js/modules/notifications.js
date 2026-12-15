/* ============================================================
   Chức năng: Thông báo (#/thong-bao)
   Tạo từ dữ liệu lượt thăm (chưa có máy chủ đẩy thông báo):
   - NVKD: ảnh không đạt, đánh giá lượt thăm, phản hồi đề xuất.
   - GĐKV / Admin: đề xuất mới, đề xuất trễ hạn, lượt thăm rủi ro cao chưa duyệt.
   Đã đọc: lưu mốc thời gian xem gần nhất theo người nhận.
   ============================================================ */
(function () {
  'use strict';

  const { ui, router, session } = DMS;
  const K = DMS.reviewKit;
  const SEEN_KEY = 'notif-seen';

  function audience() {
    const role = session.user().role;
    if (role === 'nvkd') return { key: `rep:${DMS.visits.actingRep()}`, rep: DMS.visits.actingRep(), manager: false };
    return { key: `user:${session.user().username}`, rep: null, manager: true };
  }

  function typeName(id) { return (DMS.catalog.get().proposals.find((t) => t.id === id) || {}).name || 'Đề xuất'; }

  function feed() {
    const a = audience();
    const out = [];
    const visits = DMS.visits.all().filter((v) => v.status === 'done');
    if (!a.manager) {
      if (!a.rep) return out;
      visits.filter((v) => v.rep === a.rep).forEach((v) => {
        const i = K.info(v);
        const cust = i.c ? i.c.name : v.customerId;
        const labels = new Map(K.photosOf(v).map((p) => [p.id, p.label]));
        Object.entries(v.photoReviews || {}).forEach(([pid, r]) => {
          if (r.ok) return;
          out.push({ id: `pr:${pid}`, at: r.at, kind: 'err', icon: 'image-off', photo: pid, visit: v.id,
            title: `Ảnh không đạt: ${labels.get(pid) || 'ảnh'}`, text: `${r.reason}${r.note ? ` — ${r.note}` : ''}`, sub: `${cust} · ${K.fmtDateTime(v.checkIn.at)} · ${r.by}` });
        });
        if (v.autoClosed) {
          out.push({ id: `ac:${v.id}`, at: v.checkOut.at, kind: 'err', icon: 'alarm-clock', visit: v.id,
            title: 'Lượt thăm bị tự đóng do quên check-out', text: 'Lần sau nhớ bấm Check-out trước khi rời điểm bán.', sub: `${cust} · check-in ${K.fmtDateTime(v.checkIn.at)}` });
        }
        if (v.review) {
          const R = K.RESULTS[v.review.result];
          out.push({ id: `vr:${v.id}`, at: v.review.at, kind: R.kind, visit: v.id, icon: v.review.result === 'ok' ? 'badge-check' : 'clipboard-x',
            title: `Lượt thăm được đánh giá: ${R.label}`, text: v.review.note, sub: `${cust} · ${K.fmtDateTime(v.checkIn.at)} · ${v.review.by}` });
        }
        (v.proposals || []).forEach((p) => {
          if (!p.respondedAt) return;
          out.push({ id: `pa:${p.id}:${p.respondedAt}`, at: p.respondedAt, kind: 'info', icon: 'reply', visit: v.id,
            title: `Phản hồi đề xuất (${typeName(p.typeId)})`, text: p.response, quote: p.note, sub: `${cust} · ${p.respondedBy}` });
        });
      });
    } else {
      const days = DMS.catalog.get().settings.proposalDays;
      visits.forEach((v) => {
        const i = K.info(v);
        if (!session.inScopeVisit(v, i.c)) return;
        const cust = i.c ? i.c.name : v.customerId;
        (v.proposals || []).forEach((p) => {
          const st = p.status || 'new';
          if (st === 'new') {
            out.push({ id: `pn:${p.id}`, at: p.at, kind: 'info', icon: 'message-square-plus', href: '#/de-xuat',
              title: `Đề xuất mới: ${typeName(p.typeId)}`, text: p.note, sub: `${cust} · NVKD ${i.repName}` });
          }
          const age = (Date.now() - new Date(p.at)) / 864e5;
          if ((st === 'new' || st === 'doing') && age >= days) {
            const due = new Date(new Date(p.at).getTime() + days * 864e5).toISOString();
            out.push({ id: `po:${p.id}`, at: due, kind: 'err', icon: 'alarm-clock', href: '#/de-xuat',
              title: `Đề xuất trễ hạn ${Math.floor(age)} ngày`, text: p.note, sub: `${cust} · NVKD ${i.repName}` });
          }
        });
        if (!v.review && K.score(v) >= 3) {
          out.push({ id: `rk:${v.id}`, at: v.checkOut.at, kind: 'warn', icon: 'shield-alert', href: '#/giam-sat',
            title: 'Lượt thăm rủi ro cao chưa duyệt', text: (v.flags || []).filter((f) => f.level === 'err').map((f) => f.text).join(' · '), sub: `${cust} · NVKD ${i.repName} · ${K.fmtDateTime(v.checkIn.at)}` });
        }
      });
    }
    return out.sort((x, y) => y.at.localeCompare(x.at));
  }

  function seenAt() { return (DMS.store.get(SEEN_KEY, {})[audience().key]) || ''; }
  function markSeen() {
    const all = DMS.store.get(SEEN_KEY, {});
    all[audience().key] = new Date().toISOString();
    DMS.store.set(SEEN_KEY, all);
  }
  function unread() { const s = seenAt(); return feed().filter((x) => x.at > s).length; }

  function screen(el) {
    if (!DMS.customerData.load()) { el.innerHTML = '<div class="note err">Chưa có dữ liệu khách hàng.</div>'; return; }
    const a = audience();
    const items = feed();
    const seen = seenAt();
    const fresh = items.filter((x) => x.at > seen).length;
    el.innerHTML = `
      <div class="nt">
        <div class="page-head"><div><h1>Thông báo</h1>
          <p class="muted">${a.manager ? 'Đề xuất cần xử lý và lượt thăm rủi ro cao.' : 'Phản hồi của quản lý về lượt thăm, ảnh và đề xuất của bạn.'}</p></div>
          ${fresh ? '<button class="btn" data-seen>Đánh dấu đã đọc tất cả</button>' : ''}</div>
        ${!a.manager && !a.rep ? `<div class="note">Tài khoản chưa gắn mã NVKD.</div>` : ''}
        ${items.length ? `<ul class="nt-list">${items.map((x) => {
          const href = x.href || (x.visit ? '#/tham-vieng' : '');
          const tag = href ? 'a' : 'div';
          return `<li><${tag} class="nt-item ${x.at > seen ? 'is-new' : ''}" ${href ? `href="${href}"` : ''} ${x.visit ? `data-visit="${ui.esc(x.visit)}"` : ''}>
            <span class="nt-icon nt-${x.kind}">${ui.icon(x.icon)}</span>
            <span class="nt-body">
              <span class="strong">${ui.esc(x.title)}</span>
              ${x.quote ? `<span class="nt-quote">“${ui.esc(x.quote)}”</span>` : ''}
              ${x.text ? `<span>${ui.esc(x.text)}</span>` : ''}
              <span class="cell-sub">${ui.esc(x.sub)} · ${K.fmtDateTime(x.at)}</span>
            </span>
            ${x.photo ? `<img class="nt-photo" data-photo="${ui.esc(x.photo)}" alt="Ảnh bị đánh giá không đạt">` : ''}
            ${x.at > seen ? '<span class="nt-dot" aria-label="Chưa đọc"></span>' : ''}
          </${tag}></li>`;
        }).join('')}</ul>`
          : `<div class="panel empty">${ui.icon('bell-off')}<h2>Chưa có thông báo</h2><p class="muted">Thông báo mới sẽ hiện ở đây.</p></div>`}
      </div>`;
    ui.refreshIcons();
    DMS.photos.hydrate(el);
    el.querySelectorAll('a[data-visit]').forEach((a) => a.addEventListener('click', () => {
      if (DMS.visitScreen) DMS.visitScreen.openPast(a.dataset.visit);
    }));
    el.querySelector('[data-seen]')?.addEventListener('click', () => {
      markSeen();
      screen(el);
      document.querySelectorAll('.nav-count').forEach((b) => b.remove());
    });
  }

  DMS.notifications = { unread };

  router.register('/thong-bao', {
    title: 'Thông báo',
    icon: 'bell',
    roles: ['admin', 'gdkv', 'nvkd'],
    render: screen,
  });
})();
