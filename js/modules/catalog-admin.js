/* ============================================================
   Chức năng: Danh mục (#/danh-muc) — Admin
   Tab: Công việc tại điểm bán · Thông tin thị trường · Loại đề xuất
        · Cài đặt kiểm tra · Tọa độ đã thay đổi (xuất Excel gửi SAP)
   ============================================================ */
(function () {
  'use strict';

  const { ui, router } = DMS;
  const C = DMS.catalog;
  const n = (x) => x.toLocaleString('vi-VN');

  const TABS = [
    ['tasks', 'Công việc tại điểm bán', 'list-checks'],
    ['intel', 'Thông tin thị trường', 'binoculars'],
    ['proposals', 'Loại đề xuất', 'message-square-text'],
    ['settings', 'Cài đặt kiểm tra', 'shield-check'],
    ['coords', 'Tọa độ đã thay đổi', 'map-pin'],
  ];
  const state = { tab: 'tasks', pendingOnly: true };

  // ── Bảng công việc ──────────────────────────────────────────
  function tasksTab(cat) {
    const rows = cat.tasks.map((t, i) => `
      <tr class="${t.active ? '' : 'is-off'}">
        <td class="dm-order">
          <button class="btn btn-icon btn-ghost" data-move="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Lên">${ui.icon('arrow-up')}</button>
          <button class="btn btn-icon btn-ghost" data-move="${i}" data-dir="1" ${i === cat.tasks.length - 1 ? 'disabled' : ''} aria-label="Xuống">${ui.icon('arrow-down')}</button>
        </td>
        <td><span class="strong">${ui.esc(t.name)}</span></td>
        <td>${ui.icon(C.TASK_TYPES[t.type].icon)} ${ui.esc(C.TASK_TYPES[t.type].label)}${['photo', 'before_after'].includes(t.type) ? `<div class="cell-sub">Tối thiểu ${t.minPhotos} ảnh${t.type === 'before_after' ? ' mỗi bên' : ''}</div>` : ''}</td>
        <td>${t.required ? ui.badge('Bắt buộc', 'warn') : '<span class="cell-sub">Không bắt buộc</span>'}</td>
        <td>${(t.channels || []).map((c) => `<span class="tag">${ui.esc(c)}</span>`).join(' ')}</td>
        <td>${ui.esc(C.FREQS[t.freq])}</td>
        <td>${t.active ? ui.badge('Đang dùng', 'ok') : ui.badge('Tạm ngưng', 'neutral')}</td>
        <td class="dm-actions"><button class="btn btn-sm" data-edit-task="${i}">${ui.icon('pencil')}Sửa</button></td>
      </tr>`).join('');
    return `
      <div class="panel-head"><div><h2>Công việc tại điểm bán</h2>
        <p class="muted">Checklist NVKD làm ở mỗi lượt thăm. Thứ tự ở đây là thứ tự hiện trên điện thoại.</p>
        ${cat.settings.tasksRequired ? '' : `<p class="note warn dm-note">Đang tắt "Bắt buộc làm công việc" ở tab Cài đặt kiểm tra: NVKD check-out được mà không cần làm việc nào, kể cả việc đánh dấu Bắt buộc.</p>`}</div>
        <button class="btn btn-primary" data-new-task>${ui.icon('plus')}Thêm công việc</button></div>
      <div class="table-scroll"><table class="table">
        <thead><tr><th class="dm-order">Thứ tự</th><th>Công việc</th><th>Kiểu</th><th>Bắt buộc</th><th>Áp dụng</th><th>Tần suất</th><th>Trạng thái</th><th></th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
  }

  function simpleTab(cat, key, title, desc) {
    const rows = cat[key].map((t, i) => `
      <tr class="${t.active ? '' : 'is-off'}">
        <td><span class="strong">${ui.esc(t.name)}</span></td>
        <td>${t.active ? ui.badge('Đang dùng', 'ok') : ui.badge('Tạm ngưng', 'neutral')}</td>
        <td class="dm-actions"><button class="btn btn-sm" data-edit-simple="${key}:${i}">${ui.icon('pencil')}Sửa</button></td>
      </tr>`).join('');
    return `
      <div class="panel-head"><div><h2>${title}</h2><p class="muted">${desc}</p></div>
        <button class="btn btn-primary" data-new-simple="${key}">${ui.icon('plus')}Thêm loại</button></div>
      <div class="table-scroll"><table class="table">
        <thead><tr><th>Tên</th><th>Trạng thái</th><th></th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
  }

  function settingsTab(cat) {
    const s = cat.settings;
    const num = (key, label, unit, help) => `
      <label class="field"><span class="field-label">${label}</span>
        <div class="dm-unit"><input class="input" type="number" min="0" step="1" name="${key}" value="${s[key]}"><span>${unit}</span></div>
        <span class="cell-sub">${help}</span></label>`;
    return `
      <div class="panel-head"><div><h2>Cài đặt kiểm tra</h2><p class="muted">Ngưỡng hệ thống dùng để bắt định vị lại và gắn cảnh báo cho lượt thăm.</p></div></div>
      <form class="dm-settings" id="dm-settings">
        <label class="dm-wide dm-toggle">
          <input type="checkbox" name="tasksRequired" ${s.tasksRequired ? 'checked' : ''}>
          <span class="dm-toggle-text">
            <span class="strong">Bắt buộc làm công việc tại điểm bán</span>
            <span class="cell-sub"><b>Bật:</b> làm xong việc "Bắt buộc" mới check-out được.</span>
            <span class="cell-sub"><b>Tắt:</b> mọi việc tùy chọn. Ảnh mặt tiền vẫn bắt buộc.</span>
          </span>
        </label>
        <label class="dm-wide dm-toggle">
          <input type="checkbox" name="relocateRequired" ${s.relocateRequired ? 'checked' : ''}>
          <span class="dm-toggle-text">
            <span class="strong">Bắt buộc định vị lại khi check-in lệch xa</span>
            <span class="cell-sub"><b>Bật:</b> lệch quá mức cho phép phải định vị lại mới check-in được.</span>
            <span class="cell-sub"><b>Tắt:</b> vẫn check-in, lượt thăm bị gắn cảnh báo.</span>
          </span>
        </label>
        ${num('relocateMeters', 'Lệch tối đa khi check-in', 'm', 'Lệch xa hơn mức này thì cảnh báo, hoặc bắt định vị lại nếu bật ở trên.')}
        ${num('relocateAccuracy', 'Sai số GPS tối đa khi định vị lại', 'm', 'Chỉ cho lưu tọa độ mới khi GPS đủ chính xác.')}
        ${num('weakAccuracy', 'Cảnh báo GPS yếu khi sai số lớn hơn', 'm', 'Lượt thăm có check-in sai số lớn hơn sẽ bị gắn cảnh báo.')}
        ${num('minMinutes', 'Thời gian tối thiểu tại điểm bán', 'phút', 'Ở ngắn hơn vẫn check-out được nhưng bị gắn cảnh báo.')}
        ${num('maxSpeedKmh', 'Tốc độ di chuyển bất thường', 'km/h', 'Di chuyển giữa 2 điểm bán nhanh hơn mức này bị gắn cảnh báo.')}
        <label class="field"><span class="field-label">Giờ chốt cuối ngày</span>
          <input class="input" type="time" name="autoCloseTime" value="${ui.esc(s.autoCloseTime)}" required>
          <span class="cell-sub">Lượt thăm NVKD quên check-out được hệ thống tự đóng vào giờ này và gắn cảnh báo đỏ "Quên check-out".</span></label>
        ${num('proposalDays', 'Thời hạn phản hồi đề xuất', 'ngày', 'Đề xuất của khách chưa được phản hồi sau số ngày này bị báo trễ hạn.')}
        <label class="field dm-wide"><span class="field-label">Email nhận cập nhật tọa độ (Master data SAP)</span>
          <input class="input" type="email" name="sapEmail" value="${ui.esc(s.sapEmail)}" placeholder="vd: masterdata@congty.vn" autocomplete="off">
          <span class="cell-sub">Khi NVKD định vị lại tọa độ, app mở mail soạn sẵn gửi địa chỉ này. Nhiều địa chỉ cách nhau bằng dấu phẩy.</span></label>
        <div class="dm-wide"><button class="btn btn-primary" type="submit">Lưu cài đặt</button></div>
      </form>
      <div class="dm-demo">
        <div><h3>Dữ liệu thử</h3>
          <p class="cell-sub">Tạo khoảng 24 lượt thăm đã hoàn thành của 3 NVKD (6 ngày gần đây) kèm ảnh minh họa, cảnh báo và đề xuất,
          để thử các màn hình Giám sát thăm viếng, Duyệt ảnh, Đề xuất khách hàng, Thông báo. Dữ liệu thử được đánh dấu riêng và xóa được.</p>
          <p class="cell-sub" id="dm-demo-state">${DMS.demo.count() ? `Đang có ${DMS.demo.count()} lượt thăm thử.` : 'Chưa có dữ liệu thử.'}</p></div>
        <div class="row">
          <button class="btn" data-demo-create>${ui.icon('flask-conical')}Tạo dữ liệu thử</button>
          <button class="btn btn-ghost dm-danger" data-demo-clear ${DMS.demo.count() ? '' : 'disabled'}>${ui.icon('trash-2')}Xóa dữ liệu thử</button>
        </div>
      </div>`;
  }

  function coordsTab() {
    const log = [...DMS.visits.geoLog()].reverse();
    const list = state.pendingOnly ? log.filter((g) => !g.sapDoneAt) : log;
    const p = (g) => (g ? `${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}` : '—');
    return `
      <div class="panel-head"><div><h2>Tọa độ đã thay đổi</h2>
        <p class="muted">${n(log.length)} lần định vị lại · ${n(log.filter((g) => !g.sapDoneAt).length)} chưa cập nhật SAP</p></div>
        <div class="row">
          <label class="dm-switch"><input type="checkbox" data-pending ${state.pendingOnly ? 'checked' : ''}> Chỉ chưa cập nhật SAP</label>
          <button class="btn" data-export ${list.length ? '' : 'disabled'}>${ui.icon('download')}Xuất Excel</button>
        </div></div>
      ${list.length ? `<div class="table-scroll"><table class="table">
        <thead><tr><th>Thời gian</th><th>Khách hàng</th><th>Tọa độ cũ</th><th>Tọa độ mới</th><th class="num">Lệch</th><th class="num">Sai số</th><th>Người định vị</th><th>Mail</th><th>SAP</th></tr></thead>
        <tbody>${list.map((g) => `
          <tr>
            <td>${new Date(g.at).toLocaleString('vi-VN')}</td>
            <td><span class="strong">${ui.esc(g.customerName)}</span><div class="cell-sub">${ui.esc(g.customerId)}</div></td>
            <td class="mono">${p(g.old)}</td>
            <td class="mono"><a href="https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=18/${g.lat}/${g.lng}" target="_blank" rel="noopener">${p(g)}</a></td>
            <td class="num">${g.dist != null ? DMS.geo.fmtDistance(g.dist) : 'Chưa có'}</td>
            <td class="num">${g.acc} m</td>
            <td>${ui.esc(g.by)}${g.rep ? `<div class="cell-sub">Mã ${ui.esc(g.rep)}</div>` : ''}</td>
            <td>${g.mailedAt ? ui.badge('Đã soạn', 'ok') : ui.badge('Chưa', 'neutral')}</td>
            <td><label class="dm-switch"><input type="checkbox" data-sap="${ui.esc(g.id)}" ${g.sapDoneAt ? 'checked' : ''}> Đã cập nhật</label></td>
          </tr>`).join('')}</tbody></table></div>`
        : `<div class="empty">${ui.icon('map-pin-check')}<h2>Không có tọa độ cần cập nhật</h2><p class="muted">Khi NVKD định vị lại tọa độ khách hàng, danh sách hiện ở đây.</p></div>`}`;
  }

  function exportCsv() {
    const log = [...DMS.visits.geoLog()].reverse().filter((g) => !state.pendingOnly || !g.sapDoneAt);
    const head = ['Mã KH', 'Tên KH', 'Vĩ độ cũ', 'Kinh độ cũ', 'Vĩ độ mới', 'Kinh độ mới', 'Lệch (m)', 'Sai số GPS (m)', 'Người định vị', 'Mã NV', 'Thời gian', 'Lý do', 'Đã cập nhật SAP'];
    const cell = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
    const rows = log.map((g) => [g.customerId, g.customerName, g.old ? g.old.lat : '', g.old ? g.old.lng : '', g.lat, g.lng,
      g.dist ?? '', g.acc, g.by, g.rep, new Date(g.at).toLocaleString('vi-VN'), g.reason, g.sapDoneAt ? 'Có' : 'Chưa'].map(cell).join(','));
    const csv = '﻿' + [head.map(cell).join(','), ...rows].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `toa-do-cap-nhat-SAP_${DMS.visits.dateKey()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    DMS.audit.log('geo.export', { rows: log.length });
  }

  // ── Biểu mẫu sửa (sheet) ────────────────────────────────────
  function openSheet(title, bodyHtml, onSave, onDelete) {
    const overlay = document.createElement('div');
    overlay.className = 'sheet-overlay';
    overlay.innerHTML = `
      <form class="sheet" role="dialog" aria-modal="true" aria-labelledby="dm-sheet-title">
        <div class="sheet-head"><h2 id="dm-sheet-title">${ui.esc(title)}</h2>
          <button type="button" class="btn btn-icon btn-ghost" data-close aria-label="Đóng">${ui.icon('x')}</button></div>
        <div class="sheet-body"><section class="sheet-section dm-form">${bodyHtml}</section></div>
        <div class="dm-sheet-foot">
          ${onDelete ? `<button type="button" class="btn btn-ghost dm-danger" data-delete>${ui.icon('trash-2')}Xóa</button>` : '<span></span>'}
          <div class="row"><button type="button" class="btn" data-close>Hủy</button><button type="submit" class="btn btn-primary">Lưu</button></div>
        </div>
      </form>`;
    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-close]')) close();
      if (e.target.closest('[data-delete]') && window.confirm('Xóa mục này khỏi danh mục? Dữ liệu các lượt thăm cũ vẫn giữ.')) { onDelete(); close(); }
    });
    overlay.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (onSave(new FormData(e.target), e.target) !== false) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay);
    ui.refreshIcons();
    overlay.querySelector('input, select').focus();
  }

  function editTask(el, i) {
    const cat = C.get();
    const isNew = i == null;
    const t = isNew ? { name: '', type: 'photo', minPhotos: 1, required: true, channels: [...C.CHANNELS], freq: 'visit', active: true } : cat.tasks[i];
    const body = `
      <label class="field"><span class="field-label">Tên công việc</span><input class="input" name="name" required maxlength="80" value="${ui.esc(t.name)}"></label>
      <label class="field"><span class="field-label">Kiểu ghi nhận</span>
        <select class="input" name="type">${Object.entries(C.TASK_TYPES).map(([k, v]) => `<option value="${k}" ${k === t.type ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
        <span class="cell-sub">Ảnh trước/sau dùng cho việc cần chứng minh đã làm (vệ sinh, thay tem…).</span></label>
      <label class="field"><span class="field-label">Số ảnh tối thiểu</span><input class="input" type="number" name="minPhotos" min="1" max="10" value="${t.minPhotos || 1}">
        <span class="cell-sub">Chỉ áp dụng cho kiểu chụp ảnh và ảnh trước/sau (mỗi bên).</span></label>
      <label class="field"><span class="field-label">Tần suất</span>
        <select class="input" name="freq">${Object.entries(C.FREQS).map(([k, v]) => `<option value="${k}" ${k === t.freq ? 'selected' : ''}>${v}</option>`).join('')}</select>
        <span class="cell-sub">Việc theo tuần/tháng: đã làm trong kỳ thì lượt sau không bắt buộc.</span></label>
      <fieldset class="field"><legend class="field-label">Áp dụng cho</legend>
        ${C.CHANNELS.map((c) => `<label class="dm-check"><input type="checkbox" name="channels" value="${c}" ${(t.channels || []).includes(c) ? 'checked' : ''}> ${c}</label>`).join('')}</fieldset>
      <label class="dm-check"><input type="checkbox" name="required" ${t.required ? 'checked' : ''}> Bắt buộc (chưa xong thì không check-out được)</label>
      <label class="dm-check"><input type="checkbox" name="active" ${t.active ? 'checked' : ''}> Đang dùng</label>`;
    openSheet(isNew ? 'Thêm công việc' : 'Sửa công việc', body, (fd) => {
      const channels = fd.getAll('channels');
      if (!channels.length) { ui.toast('Chọn ít nhất một kênh áp dụng.', 'warn'); return false; }
      const next = {
        ...t,
        id: t.id || C.newId('t'),
        name: fd.get('name').trim(),
        type: fd.get('type'),
        minPhotos: Math.max(1, +fd.get('minPhotos') || 1),
        freq: fd.get('freq'),
        channels,
        required: fd.get('required') === 'on',
        active: fd.get('active') === 'on',
      };
      if (isNew) cat.tasks.push(next); else cat.tasks[i] = next;
      C.save(cat, 'tasks');
      ui.toast('Đã lưu công việc', 'ok');
      renderTab(el);
      return true;
    }, isNew ? null : () => { cat.tasks.splice(i, 1); C.save(cat, 'tasks'); renderTab(el); });
  }

  function editSimple(el, key, i) {
    const cat = C.get();
    const isNew = i == null;
    const t = isNew ? { name: '', active: true } : cat[key][i];
    const label = key === 'intel' ? 'loại thông tin thị trường' : 'loại đề xuất';
    const body = `
      <label class="field"><span class="field-label">Tên ${label}</span><input class="input" name="name" required maxlength="80" value="${ui.esc(t.name)}"></label>
      ${key === 'intel' ? '<p class="cell-sub">NVKD chỉ chụp ảnh và ghi chú ngắn cho loại này, không phải nhập số liệu.</p>' : ''}
      <label class="dm-check"><input type="checkbox" name="active" ${t.active ? 'checked' : ''}> Đang dùng</label>`;
    openSheet(`${isNew ? 'Thêm' : 'Sửa'} ${label}`, body, (fd) => {
      const next = { ...t, id: t.id || C.newId(key === 'intel' ? 'i' : 'p'), name: fd.get('name').trim(), active: fd.get('active') === 'on' };
      if (isNew) cat[key].push(next); else cat[key][i] = next;
      C.save(cat, key);
      ui.toast('Đã lưu', 'ok');
      renderTab(el);
      return true;
    }, isNew ? null : () => { cat[key].splice(i, 1); C.save(cat, key); renderTab(el); });
  }

  // ── Màn hình ────────────────────────────────────────────────
  function renderTab(el) {
    const cat = C.get();
    el.querySelectorAll('[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === state.tab);
      b.setAttribute('aria-selected', b.dataset.tab === state.tab);
    });
    const box = el.querySelector('#dm-body');
    if (state.tab === 'tasks') box.innerHTML = tasksTab(cat);
    else if (state.tab === 'intel') box.innerHTML = simpleTab(cat, 'intel', 'Thông tin thị trường', 'Loại thông tin NVKD ghi nhận ở điểm bán: chỉ chụp ảnh và ghi chú ngắn.');
    else if (state.tab === 'proposals') box.innerHTML = simpleTab(cat, 'proposals', 'Loại đề xuất của khách hàng', 'NVKD chọn loại khi ghi đề xuất; Giám đốc khu vực phản hồi theo loại.');
    else if (state.tab === 'settings') box.innerHTML = settingsTab(cat);
    else box.innerHTML = coordsTab();
    ui.refreshIcons();
  }

  function render(el) {
    el.innerHTML = `
      <div class="page-head"><div><h1>Danh mục</h1>
        <p class="muted">Công việc, thông tin thị trường, loại đề xuất và ngưỡng kiểm tra dùng trong chức năng Thăm viếng.</p></div></div>
      <div class="view-tabs dm-tabs" role="tablist" aria-label="Danh mục">
        ${TABS.map(([k, label, icon]) => `<button class="view-tab" role="tab" data-tab="${k}">${ui.icon(icon)}<span>${label}</span></button>`).join('')}
      </div>
      <section class="panel" id="dm-body"></section>`;
    renderTab(el);

    el.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      if (t('[data-tab]')) { state.tab = t('[data-tab]').dataset.tab; renderTab(el); }
      else if (t('[data-new-task]')) editTask(el, null);
      else if (t('[data-edit-task]')) editTask(el, +t('[data-edit-task]').dataset.editTask);
      else if (t('[data-new-simple]')) editSimple(el, t('[data-new-simple]').dataset.newSimple, null);
      else if (t('[data-edit-simple]')) { const [k, i] = t('[data-edit-simple]').dataset.editSimple.split(':'); editSimple(el, k, +i); }
      else if (t('[data-move]')) {
        const b = t('[data-move]');
        const cat = C.get();
        const i = +b.dataset.move;
        const j = i + +b.dataset.dir;
        [cat.tasks[i], cat.tasks[j]] = [cat.tasks[j], cat.tasks[i]];
        C.save(cat, 'tasks');
        renderTab(el);
      } else if (t('[data-export]')) exportCsv();
      else if (t('[data-demo-create]')) {
        const b = t('[data-demo-create]');
        b.disabled = true;
        const st = el.querySelector('#dm-demo-state');
        DMS.demo.create((i, total) => { st.textContent = `Đang tạo ${i}/${total} lượt thăm…`; }).then((r) => {
          ui.toast(`Đã tạo ${r.visits} lượt thăm thử của ${r.reps.join(', ')}`, 'ok');
          renderTab(el);
        });
      } else if (t('[data-demo-clear]')) {
        if (!window.confirm('Xóa toàn bộ lượt thăm thử và ảnh minh họa? Dữ liệu thật không bị ảnh hưởng.')) return;
        DMS.demo.clear().then((k) => { ui.toast(`Đã xóa ${k} lượt thăm thử`, 'ok'); renderTab(el); });
      }
    });

    el.addEventListener('change', (e) => {
      if (e.target.dataset.pending !== undefined) { state.pendingOnly = e.target.checked; renderTab(el); }
      else if (e.target.dataset.sap) {
        DMS.visits.updateGeoLog(e.target.dataset.sap, { sapDoneAt: e.target.checked ? new Date().toISOString() : null });
        DMS.audit.log('geo.sap-mark', { id: e.target.dataset.sap, done: e.target.checked });
        renderTab(el);
      }
    });

    el.addEventListener('submit', (e) => {
      if (e.target.id !== 'dm-settings') return;
      e.preventDefault();
      const fd = new FormData(e.target);
      const cat = C.get();
      ['relocateMeters', 'relocateAccuracy', 'weakAccuracy', 'minMinutes', 'maxSpeedKmh', 'proposalDays'].forEach((k) => {
        cat.settings[k] = Math.max(0, Math.round(+fd.get(k) || 0));
      });
      const email = fd.get('sapEmail').trim();
      if (email && !email.split(',').every((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.trim()))) {
        ui.toast('Địa chỉ email chưa đúng định dạng.', 'warn');
        return;
      }
      cat.settings.sapEmail = email;
      cat.settings.relocateRequired = fd.get('relocateRequired') === 'on';
      cat.settings.tasksRequired = fd.get('tasksRequired') === 'on';
      if (/^\d{2}:\d{2}$/.test(fd.get('autoCloseTime') || '')) cat.settings.autoCloseTime = fd.get('autoCloseTime');
      C.save(cat, 'settings');
      ui.toast('Đã lưu cài đặt', 'ok');
    });
  }

  router.register('/danh-muc', {
    title: 'Danh mục',
    icon: 'list-checks',
    roles: ['admin'],
    render,
  });
})();
