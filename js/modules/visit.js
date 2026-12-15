/* ============================================================
   Chức năng: Thăm viếng (#/tham-vieng) — NVKD trên điện thoại
   Hôm nay → Check-in (GPS + ảnh mặt tiền) → Công việc → Thông tin
   thị trường → Đề xuất của khách → Check-out.
   - Đi theo thứ tự nào cũng được: danh sách xếp theo khoảng cách.
   - Check-in lệch quá ngưỡng (mặc định 300 m) hoặc khách chưa có tọa độ
     → bắt định vị lại tại điểm bán, lưu tọa độ mới, soạn mail gửi SAP.
   - Gắn cờ rủi ro thay vì chặn: GPS yếu, thời gian ngắn, check-out xa,
     di chuyển bất thường, tọa độ trùng, ảnh trùng, ngoài kế hoạch.
   ============================================================ */
(function () {
  'use strict';

  const { ui, router, session } = DMS;
  const n = (x) => x.toLocaleString('vi-VN');
  const fmtTime = (iso) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const fmtDate = (iso) => new Date(iso).toLocaleDateString('vi-VN');
  const WEEKDAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  const state = {
    view: 'today',     // 'today' | 'visit'
    custId: null,
    pos: null,         // vị trí gần nhất của NVKD
    locating: '',      // thông báo đang lấy GPS
    reloc: null,       // { pos, dist } khi bắt buộc định vị lại
    q: '',             // tìm khách ngoài kế hoạch
    prop: null,        // nháp đề xuất { typeId, note, photos[] }
    pastId: null,      // mở lại một lượt thăm ngày trước (chỉ xem), từ Thông báo
  };
  let DATA = null;
  let ROOT = null;

  // ── Dữ liệu ─────────────────────────────────────────────────
  const today = () => DMS.visits.dateKey();
  const cat = () => DMS.catalog.get();

  function repIndex(code) { return DATA.reps.findIndex((r) => r.code === code); }
  function repName(code) { const i = repIndex(code); return i >= 0 ? DATA.reps[i].name : code; }

  function repCustomers(code) {
    const i = repIndex(code);
    return i < 0 ? [] : DATA.rows.filter((c) => c.rep === i && c.active);
  }

  /** Khách trong lịch hôm nay (tuyến − bỏ bớt + bổ sung), theo menu Lịch thăm viếng. */
  function plannedCustomers(code) {
    const plan = (DMS.store.get('visit-plans', {})[code] || {})[today()];
    if (!plan) return { plan: null, list: [] };
    const removed = new Set(plan.removed);
    const base = DATA.rows.filter((c) => c.active && c.route >= 0 && DATA.routes[c.route].code === plan.route && !removed.has(c.id));
    const extra = plan.added.map((id) => DATA.index.get(id)).filter(Boolean);
    return { plan, list: [...base, ...extra] };
  }

  function todayVisits(code) { return DMS.visits.forRepDate(code, today()); }
  function visitOf(code, custId) {
    if (state.pastId) {
      const p = DMS.visits.get(state.pastId);
      if (p && p.customerId === custId) return p;
    }
    return todayVisits(code).find((v) => v.customerId === custId) || null;
  }
  function openVisit(code) { return todayVisits(code).find((v) => v.status === 'open') || null; }

  function distanceTo(c) {
    if (!state.pos || c.lat == null) return null;
    return DMS.geo.meters(state.pos, c);
  }

  // ── Công việc áp dụng cho khách ────────────────────────────
  function samePeriod(freq, a, b) {
    if (freq === 'month') return a.slice(0, 7) === b.slice(0, 7);
    if (freq === 'week') {
      const monday = (k) => { const d = new Date(k); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return d.toDateString(); };
      return monday(a) === monday(b);
    }
    return false;
  }

  function taskDone(t, rec) {
    if (!rec) return false;
    const min = Math.max(1, t.minPhotos || 1);
    if (t.type === 'photo') return (rec.photos || []).length >= min;
    if (t.type === 'before_after') return (rec.before || []).length >= min && (rec.after || []).length >= min;
    if (t.type === 'confirm') return !!rec.done;
    if (t.type === 'text') return !!(rec.text || '').trim();
    return false;
  }

  /** Công việc theo kênh; việc tuần/tháng đã làm ở lượt trước thì không bắt buộc. */
  function tasksFor(c, visit) {
    const channel = DATA.channels[c.channel];
    const earlier = DMS.visits.forCustomer(c.id).filter((v) => v.status === 'done' && v.id !== visit.id);
    return cat().tasks.filter((t) => t.active && (t.channels || []).includes(channel)).map((t) => {
      let doneOn = null;
      if (t.freq !== 'visit') {
        const prev = earlier.find((v) => samePeriod(t.freq, v.date, visit.date) && taskDone(t, v.tasks[t.id]));
        if (prev) doneOn = prev.date;
      }
      // Admin tắt "Bắt buộc làm công việc" (Danh mục → Cài đặt) thì mọi việc đều tùy chọn
      return { ...t, doneOn, required: t.required && !doneOn && cat().settings.tasksRequired };
    });
  }

  function missingRequired(c, visit) {
    return tasksFor(c, visit).filter((t) => t.required && !taskDone(t, visit.tasks[t.id]));
  }

  // ── Ảnh ────────────────────────────────────────────────────
  async function takePhoto(visit, c, kind, title) {
    const p = visit.checkIn;
    const shot = await DMS.camera.capture({
      title,
      stamp: [
        `KH ${c.id} · ${c.name}`.slice(0, 80),
        `NV ${repName(visit.rep)} (${visit.rep}) · GPS ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} ±${p.acc}m`,
      ],
    });
    if (!shot) return null;
    const id = `ph-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const similar = await DMS.photos.findSimilar(shot.hash, { visitId: visit.id });
    await DMS.photos.put({
      id, blob: shot.blob, hash: shot.hash, at: new Date().toISOString(),
      visitId: visit.id, customerId: c.id, rep: visit.rep, kind,
    });
    if (similar.length) {
      visit.photoFlags = visit.photoFlags || [];
      const otherCustomer = similar.some((s) => s.customerId !== c.id);
      visit.photoFlags.push({ photo: id, similarTo: similar.map((s) => s.id), otherCustomer, at: new Date().toISOString() });
      ui.toast(otherCustomer
        ? 'Ảnh này rất giống ảnh đã chụp ở khách hàng khác. Hệ thống đã ghi nhận để kiểm tra.'
        : 'Ảnh này rất giống ảnh lượt trước của khách này. Hệ thống đã ghi nhận để kiểm tra.', 'warn');
    }
    return id;
  }

  function thumbs(ids, removable, path, reviews) {
    return (ids || []).map((id) => `
      <div class="vs-thumb ${reviews && reviews[id] && !reviews[id].ok ? 'is-bad' : ''}">
        <img data-photo="${ui.esc(id)}" alt="Ảnh đã chụp">
        ${reviews && reviews[id] && !reviews[id].ok ? `<span class="vs-thumb-bad" title="${ui.esc(reviews[id].reason)}">Không đạt</span>` : ''}
        ${removable ? `<button class="vs-thumb-del" data-del-photo="${ui.esc(id)}" data-path="${ui.esc(path)}" aria-label="Xóa ảnh">${ui.icon('x')}</button>` : ''}
      </div>`).join('');
  }

  // ── Màn hình: Hôm nay ───────────────────────────────────────
  function statusOf(v) {
    if (!v) return ui.badge('Chưa đến', 'neutral');
    if (v.status === 'open') return ui.badge('Đang thăm', 'info');
    if (v.autoClosed) return ui.badge('Quên check-out', 'err');
    const bad = (v.flags || []).filter((f) => f.level !== 'info').length;
    return bad ? ui.badge(`Hoàn thành · ${bad} cảnh báo`, 'warn') : ui.badge('Hoàn thành', 'ok');
  }

  function custCard(c, v, { unplanned } = {}) {
    const d = distanceTo(c);
    return `
      <li><button class="vs-cust ${v && v.status === 'done' ? 'is-done' : ''}" data-open="${ui.esc(c.id)}">
        <div class="vs-cust-main">
          <span class="strong">${ui.esc(c.name)}</span>
          <span class="cell-sub">${ui.esc(c.id)} · ${ui.esc(DATA.channels[c.channel])}${unplanned ? ' · Ngoài kế hoạch' : ''}</span>
          <span class="cell-sub vs-addr">${ui.esc(c.address)}</span>
          <span class="vs-cust-status">${statusOf(v)}</span>
        </div>
        <div class="vs-cust-dist">
          ${d != null ? `<span class="strong">${DMS.geo.fmtDistance(d)}</span>` : `<span class="cell-sub">${c.lat == null ? 'Chưa có tọa độ' : '—'}</span>`}
          ${ui.icon('chevron-right')}
        </div>
      </button></li>`;
  }

  function renderToday() {
    const code = DMS.visits.actingRep();
    const repOpts = [...DATA.reps].map((r) => r).sort((a, b) => a.name.localeCompare(b.name, 'vi'))
      .map((r) => `<option value="${ui.esc(r.code)}" ${r.code === code ? 'selected' : ''}>${ui.esc(r.name)} (${ui.esc(r.code)})</option>`).join('');
    const d = new Date();
    const head = `
      <div class="vs-head">
        <div>
          <h1>Thăm viếng hôm nay</h1>
          <p class="muted">${WEEKDAY[d.getDay()]}, ${fmtDate(d)}</p>
        </div>
      </div>
      ${DMS.session.user().role === 'nvkd' ? '' : `<label class="field vs-rep">
        <span class="field-label">Thao tác thay NVKD (chỉ Admin, để chạy thử)</span>
        <select class="input" id="vs-rep"><option value="">— Chọn NVKD —</option>${repOpts}</select>
      </label>`}`;

    if (!code) {
      ROOT.innerHTML = `${head}<div class="panel empty">${ui.icon('user-round')}<h2>Chọn nhân viên kinh doanh</h2>
        <p class="muted">Chọn NVKD ở trên để xem lịch thăm viếng hôm nay.</p></div>`;
      ui.refreshIcons();
      return;
    }

    const { plan, list } = plannedCustomers(code);
    const visits = todayVisits(code);
    const vmap = new Map(visits.map((v) => [v.customerId, v]));
    const plannedIds = new Set(list.map((c) => c.id));
    const doneCount = list.filter((c) => (vmap.get(c.id) || {}).status === 'done').length;
    const open = visits.find((v) => v.status === 'open');

    const order = (c) => {
      const v = vmap.get(c.id);
      if (v && v.status === 'open') return -1;
      if (v && v.status === 'done') return 1e9;
      const dd = distanceTo(c);
      return dd == null ? 1e8 : dd;
    };
    const sorted = [...list].sort((a, b) => order(a) - order(b));
    const unplannedVisits = visits.filter((v) => !plannedIds.has(v.customerId));

    // Tìm khách ngoài kế hoạch
    let search = '';
    if (state.q.trim()) {
      const q = DMS.customerData.fold(state.q.trim());
      const res = repCustomers(code).filter((c) => !plannedIds.has(c.id) && c.search.includes(q)).slice(0, 20);
      search = `<ul class="vs-list">${res.map((c) => custCard(c, vmap.get(c.id), { unplanned: true })).join('')
        || '<li class="cell-sub vs-none">Không tìm thấy khách hàng của bạn khớp từ khóa.</li>'}</ul>`;
    }

    const pct = list.length ? Math.round((doneCount / list.length) * 100) : 0;
    ROOT.innerHTML = `
      ${head}
      <section class="panel vs-progress">
        <div class="vs-progress-row">
          <div><span class="kpi-label">Đã thăm</span><div class="kpi-value">${n(doneCount)}<span class="vs-of">/${n(list.length)}</span></div></div>
          <div class="vs-gps">
            <span class="cell-sub">${state.locating
              ? ui.esc(state.locating)
              : state.pos ? `Vị trí của bạn · sai số ${state.pos.acc} m · ${fmtTime(state.pos.at)}` : 'Chưa có vị trí của bạn'}</span>
            <button class="btn btn-sm" data-locate ${state.locating ? 'disabled' : ''}>${ui.icon('locate-fixed')}Cập nhật vị trí</button>
          </div>
        </div>
        <div class="vs-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Tiến độ hôm nay"><span style="width:${pct}%"></span></div>
      </section>

      ${open ? `
        <button class="vs-resume" data-open="${ui.esc(open.customerId)}">
          ${ui.icon('timer')}
          <span><span class="strong">Đang thăm: ${ui.esc((DATA.index.get(open.customerId) || {}).name || open.customerId)}</span>
          <span class="cell-sub">Check-in lúc ${fmtTime(open.checkIn.at)} · bấm để tiếp tục</span></span>
          ${ui.icon('chevron-right')}
        </button>` : ''}

      <section class="vs-section">
        <h2>Khách hàng theo lịch ${plan ? `<span class="cell-sub">· ${ui.esc(DATA.routes.find((r) => r.code === plan.route)?.name || plan.route)} · xếp theo khoảng cách</span>` : ''}</h2>
        ${plan ? `<ul class="vs-list">${sorted.map((c) => custCard(c, vmap.get(c.id))).join('')}</ul>`
          : `<div class="note">Hôm nay chưa có lịch thăm viếng. Giám đốc khu vực lập lịch ở menu Lịch thăm viếng. Bạn vẫn có thể thăm khách ngoài kế hoạch bên dưới.</div>`}
      </section>

      ${unplannedVisits.length ? `
        <section class="vs-section">
          <h2>Ngoài kế hoạch</h2>
          <ul class="vs-list">${unplannedVisits.map((v) => custCard(DATA.index.get(v.customerId), v, { unplanned: true })).join('')}</ul>
        </section>` : ''}

      <section class="vs-section">
        <h2>Thăm khách ngoài kế hoạch</h2>
        <div class="input-icon">
          ${ui.icon('search')}
          <label class="sr-only" for="vs-q">Tìm khách hàng của bạn</label>
          <input id="vs-q" class="input" type="search" placeholder="Tìm mã, tên, địa chỉ khách của bạn…" value="${ui.esc(state.q)}" autocomplete="off">
        </div>
        <div id="vs-search">${search}</div>
      </section>`;
    ui.refreshIcons();
  }

  // ── Màn hình: Thăm một khách ────────────────────────────────
  function voiceBtn(target) {
    const ok = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
    return ok ? `<button class="btn btn-icon btn-ghost vs-mic" data-voice="${target}" aria-label="Nói để nhập ghi chú">${ui.icon('mic')}</button>` : '';
  }

  function taskCard(t, rec, editable) {
    const done = taskDone(t, rec);
    const type = DMS.catalog.TASK_TYPES[t.type] || {};
    const min = Math.max(1, t.minPhotos || 1);
    let body = '';
    if (t.doneOn) {
      body = `<p class="cell-sub">Đã làm ngày ${fmtDate(t.doneOn)} (${DMS.catalog.FREQS[t.freq].toLowerCase()}). Không bắt buộc lần này.</p>`;
    }
    if (t.type === 'photo') {
      body += `<div class="vs-thumbs">${thumbs(rec && rec.photos, editable, `tasks.${t.id}.photos`)}
        ${editable ? `<button class="vs-shot" data-shot="tasks.${t.id}.photos" data-title="${ui.esc(t.name)}">${ui.icon('camera')}<span>Chụp${min > 1 ? ` (${(rec && rec.photos || []).length}/${min})` : ''}</span></button>` : ''}</div>`;
    } else if (t.type === 'before_after') {
      body += ['before', 'after'].map((k) => `
        <div class="vs-ba"><span class="label">${k === 'before' ? 'Trước' : 'Sau'}</span>
          <div class="vs-thumbs">${thumbs(rec && rec[k], editable, `tasks.${t.id}.${k}`)}
          ${editable ? `<button class="vs-shot" data-shot="tasks.${t.id}.${k}" data-title="${ui.esc(t.name)} — ${k === 'before' ? 'trước' : 'sau'}">${ui.icon('camera')}<span>Chụp</span></button>` : ''}</div>
        </div>`).join('');
    } else if (t.type === 'confirm') {
      body += `<label class="vs-confirm"><input type="checkbox" data-confirm="${t.id}" ${rec && rec.done ? 'checked' : ''} ${editable ? '' : 'disabled'}> Đã thực hiện</label>`;
    } else if (t.type === 'text') {
      body += `<div class="vs-note"><textarea class="input" rows="2" data-text="tasks.${t.id}.text" placeholder="Nhập ghi chú…" ${editable ? '' : 'disabled'}>${ui.esc(rec && rec.text || '')}</textarea>${editable ? voiceBtn(`tasks.${t.id}.text`) : ''}</div>`;
    }
    return `
      <li class="vs-task ${done ? 'is-done' : ''}">
        <div class="vs-task-head">
          <span class="vs-check">${ui.icon(done ? 'circle-check' : type.icon || 'circle')}</span>
          <span class="strong">${ui.esc(t.name)}${t.required ? ' <span class="vs-req" aria-label="bắt buộc">*</span>' : ''}</span>
          ${done ? ui.badge('Xong', 'ok') : t.required ? ui.badge('Bắt buộc', 'warn') : ''}
        </div>
        ${body}
      </li>`;
  }

  function renderVisit() {
    const code = DMS.visits.actingRep();
    const c = DATA.index.get(state.custId);
    if (!c || !code) { state.view = 'today'; renderToday(); return; }
    const v = visitOf(code, c.id);
    const s = cat().settings;
    const d = distanceTo(c);
    const editable = v && v.status === 'open';
    const plannedIds = new Set(plannedCustomers(code).list.map((x) => x.id));

    const header = `
      <button class="btn btn-ghost vs-back" data-back>${ui.icon('chevron-left')}Hôm nay</button>
      <section class="panel vs-custhead">
        <div class="vs-custhead-main">
          ${state.pastId && v && v.date !== today() ? `<div>${ui.badge(`Lượt thăm ngày ${v.date.split('-').reverse().join('/')}`, 'info')}</div>` : ''}
          <span class="label">Mã KH ${ui.esc(c.id)} · ${ui.esc(DATA.channels[c.channel])}${plannedIds.has(c.id) ? '' : ' · Ngoài kế hoạch'}</span>
          <h1>${ui.esc(c.name)}</h1>
          <p class="cell-sub">${ui.esc(c.address)}</p>
          <div class="row vs-custhead-meta">
            ${c.phone ? `<a class="btn btn-sm" href="tel:${ui.esc(c.phone)}">${ui.icon('phone')}Gọi</a>` : ''}
            ${c.lat != null ? `<a class="btn btn-sm" href="https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}" target="_blank" rel="noopener">${ui.icon('navigation')}Chỉ đường</a>` : ''}
            ${c.gps ? ui.badge('Tọa độ GPS tại điểm bán', 'ok') : c.lat == null ? ui.badge('Chưa có tọa độ', 'warn') : ui.badge('Tọa độ gần đúng', 'warn')}
            ${d != null ? `<span class="cell-sub">Cách bạn ${DMS.geo.fmtDistance(d)}</span>` : ''}
          </div>
        </div>
      </section>`;

    // Chưa check-in
    if (!v) {
      const busy = state.locating;
      let body;
      if (state.reloc) {
        const r = state.reloc;
        const accOk = r.pos.acc <= s.relocateAccuracy;
        body = `
          <div class="note warn">
            ${r.dist == null
              ? 'Khách hàng này chưa có tọa độ trong hệ thống.'
              : `Vị trí của bạn cách tọa độ đã lưu <strong>${DMS.geo.fmtDistance(r.dist)}</strong> (quá ${s.relocateMeters} m).`}
            Bạn cần <strong>định vị lại tọa độ khách hàng</strong> tại điểm bán để tiếp tục.
          </div>
          <div class="vs-gpsbox ${accOk ? 'ok' : ''}">
            ${ui.icon(accOk ? 'circle-check' : 'triangle-alert')}
            <span>Sai số GPS hiện tại: <strong>${r.pos.acc} m</strong> (cần ≤ ${s.relocateAccuracy} m).
            ${accOk ? 'Đạt yêu cầu.' : 'Hãy ra ngoài trời, đứng trước cửa điểm bán rồi đo lại.'}</span>
          </div>
          ${busy ? `<p class="cell-sub">${ui.esc(busy)}</p>` : ''}
          <div class="vs-actions">
            ${accOk
              ? '<button class="btn btn-primary" data-relocate>Định vị lại và chụp mặt tiền</button>'
              : '<button class="btn btn-primary" data-checkin>Đo lại vị trí</button>'}
            <button class="btn" data-cancel-reloc>Hủy</button>
          </div>`;
      } else {
        const other = openVisit(code);
        body = other
          ? `<div class="note warn">Bạn đang thăm <strong>${ui.esc((DATA.index.get(other.customerId) || {}).name)}</strong>. Hãy check-out khách đó trước khi check-in khách khác.</div>
             <button class="btn" data-open="${ui.esc(other.customerId)}">Đến lượt thăm đang mở</button>`
          : `<p class="muted">Check-in khi bạn đã đến điểm bán: hệ thống lấy vị trí GPS và yêu cầu chụp ảnh mặt tiền.</p>
             ${!s.relocateRequired && d != null && d > s.relocateMeters ? `<div class="note warn">Bạn đang cách tọa độ khách hàng <strong>${DMS.geo.fmtDistance(d)}</strong> (quá ${s.relocateMeters} m).
               Vẫn check-in được, nhưng lượt thăm sẽ bị gắn cảnh báo để quản lý kiểm tra.</div>` : ''}
             ${busy ? `<p class="cell-sub vs-busy">${ui.icon('loader-circle', 'spin')}${ui.esc(busy)}</p>` : ''}
             <div class="vs-actions"><button class="btn btn-primary" data-checkin ${busy ? 'disabled' : ''}>Check-in</button></div>`;
      }
      ROOT.innerHTML = `${header}<section class="panel vs-step"><div class="vs-step-head"><span class="vs-num">1</span><h2>Check-in</h2></div>${body}</section>`;
      ui.refreshIcons();
      return;
    }

    const tasks = tasksFor(c, v);
    const missing = missingRequired(c, v);
    const geoEntry = v.checkIn.relocated ? DMS.visits.geoLog().find((g) => g.id === v.checkIn.geoLogId) : null;
    const intelTypes = cat().intel.filter((t) => t.active);
    const propTypes = cat().proposals.filter((t) => t.active);

    const checkinBox = `
      <section class="panel vs-step">
        <div class="vs-step-head"><span class="vs-num is-done">${ui.icon('check')}</span><h2>Check-in lúc ${fmtTime(v.checkIn.at)}</h2></div>
        <div class="vs-checkin">
          <div class="vs-thumbs">${thumbs([v.checkIn.photo], false)}</div>
          <div class="cell-sub">
            GPS ${v.checkIn.lat.toFixed(5)}, ${v.checkIn.lng.toFixed(5)} · sai số ${v.checkIn.acc} m<br>
            ${v.checkIn.relocated
              ? `Đã định vị lại tọa độ khách hàng${v.checkIn.dist != null ? ` (lệch ${DMS.geo.fmtDistance(v.checkIn.dist)})` : ''}`
              : v.checkIn.dist == null ? ui.badge('Khách chưa có tọa độ', 'warn')
              : v.checkIn.far ? ui.badge(`Cách tọa độ khách hàng ${DMS.geo.fmtDistance(v.checkIn.dist)} (quá ${cat().settings.relocateMeters} m)`, 'warn')
              : `Cách tọa độ khách hàng ${DMS.geo.fmtDistance(v.checkIn.dist)}`}
          </div>
        </div>
        ${geoEntry ? `
          <div class="vs-sap ${geoEntry.mailedAt ? 'is-sent' : ''}">
            ${ui.icon(geoEntry.mailedAt ? 'mail-check' : 'mail')}
            <span>${geoEntry.mailedAt
              ? `Đã mở mail cập nhật SAP lúc ${fmtTime(geoEntry.mailedAt)}.`
              : 'Gửi mail để bộ phận Master data cập nhật tọa độ trên SAP.'}
              ${cat().settings.sapEmail ? '' : '<br><span class="cell-sub">Admin chưa cài địa chỉ người nhận; bạn nhập người nhận trong app mail.</span>'}</span>
            <a class="btn btn-sm" href="${ui.esc(DMS.visits.sapMailto(geoEntry, c, cat().settings.sapEmail))}" data-mailed="${ui.esc(geoEntry.id)}">${geoEntry.mailedAt ? 'Gửi lại' : 'Soạn mail'}</a>
          </div>` : ''}
      </section>`;

    if (v.status === 'done') {
      ROOT.innerHTML = `${header}${checkinBox}${renderDoneSummary(c, v, tasks)}`;
      ui.refreshIcons();
      DMS.photos.hydrate(ROOT);
      return;
    }

    const intelHtml = intelTypes.map((t) => {
      const rec = v.intel[t.id] || {};
      return `
        <li class="vs-task">
          <div class="vs-task-head"><span class="vs-check">${ui.icon((rec.photos || []).length || (rec.note || '').trim() ? 'circle-check' : 'circle-dashed')}</span>
            <span class="strong">${ui.esc(t.name)}</span></div>
          <div class="vs-thumbs">${thumbs(rec.photos, true, `intel.${t.id}.photos`)}
            <button class="vs-shot" data-shot="intel.${t.id}.photos" data-title="${ui.esc(t.name)}">${ui.icon('camera')}<span>Chụp</span></button></div>
          <div class="vs-note"><textarea class="input" rows="2" data-text="intel.${t.id}.note" placeholder="Ghi chú (không bắt buộc)…">${ui.esc(rec.note || '')}</textarea>${voiceBtn(`intel.${t.id}.note`)}</div>
        </li>`;
    }).join('');

    const props = v.proposals.map((p) => `
      <li class="vs-prop">
        <div class="vs-task-head"><span class="vs-check">${ui.icon('message-square-text')}</span>
          <span class="strong">${ui.esc((propTypes.find((x) => x.id === p.typeId) || cat().proposals.find((x) => x.id === p.typeId) || {}).name || 'Đề xuất')}</span>
          <button class="btn btn-icon btn-ghost" data-del-prop="${ui.esc(p.id)}" aria-label="Xóa đề xuất">${ui.icon('trash-2')}</button></div>
        <p>${ui.esc(p.note)}</p>
        ${p.photos.length ? `<div class="vs-thumbs">${thumbs(p.photos, false)}</div>` : ''}
      </li>`).join('');

    const draft = state.prop;
    const propForm = draft ? `
      <div class="vs-propform">
        <label class="field"><span class="field-label">Loại đề xuất</span>
          <select class="input" id="vs-prop-type">${propTypes.map((t) => `<option value="${t.id}" ${t.id === draft.typeId ? 'selected' : ''}>${ui.esc(t.name)}</option>`).join('')}</select></label>
        <label class="field"><span class="field-label">Nội dung khách đề xuất</span>
          <div class="vs-note"><textarea class="input" rows="3" id="vs-prop-note" data-text="prop.note" placeholder="Khách hàng đề xuất…">${ui.esc(draft.note)}</textarea>${voiceBtn('prop.note')}</div></label>
        <div class="vs-thumbs">${thumbs(draft.photos, true, 'prop.photos')}
          <button class="vs-shot" data-shot="prop.photos" data-title="Ảnh kèm đề xuất">${ui.icon('camera')}<span>Ảnh kèm</span></button></div>
        <div class="row"><button class="btn" data-save-prop>${ui.icon('check')}Lưu đề xuất</button><button class="btn btn-ghost" data-cancel-prop>Hủy</button></div>
      </div>` : `<button class="btn" data-new-prop>${ui.icon('plus')}Thêm đề xuất của khách</button>`;

    ROOT.innerHTML = `
      ${header}
      ${checkinBox}
      <section class="panel vs-step">
        <div class="vs-step-head"><span class="vs-num">2</span><h2>Công việc tại điểm bán</h2>
          <span class="cell-sub">${tasks.filter((t) => taskDone(t, v.tasks[t.id])).length}/${tasks.length} xong</span></div>
        <ul class="vs-tasks">${tasks.map((t) => taskCard(t, v.tasks[t.id], true)).join('') || '<li class="cell-sub">Không có công việc nào cho kênh này.</li>'}</ul>
      </section>
      <section class="panel vs-step">
        <div class="vs-step-head"><span class="vs-num">3</span><h2>Thông tin thị trường</h2><span class="cell-sub">Không bắt buộc · chụp ảnh, ghi chú ngắn</span></div>
        <ul class="vs-tasks">${intelHtml}</ul>
      </section>
      <section class="panel vs-step">
        <div class="vs-step-head"><span class="vs-num">4</span><h2>Đề xuất của khách hàng</h2><span class="cell-sub">${v.proposals.length} đề xuất</span></div>
        ${props ? `<ul class="vs-tasks">${props}</ul>` : ''}
        ${propForm}
      </section>
      <div class="vs-footer">
        ${missing.length ? `<p class="cell-sub">Còn ${missing.length} việc bắt buộc: ${missing.map((t) => ui.esc(t.name)).join(', ')}</p>` : ''}
        ${state.locating ? `<p class="cell-sub vs-busy">${ui.icon('loader-circle', 'spin')}${ui.esc(state.locating)}</p>` : ''}
        <button class="btn btn-primary" data-checkout ${missing.length || state.locating ? 'disabled' : ''}>Check-out</button>
      </div>`;
    ui.refreshIcons();
    DMS.photos.hydrate(ROOT);
  }

  function feedbackHtml(v) {
    const K = DMS.reviewKit;
    if (!K) return '';
    const bad = K.photosOf(v).filter((p) => p.review && !p.review.ok);
    const answered = (v.proposals || []).filter((p) => p.respondedAt);
    if (!v.review && !bad.length && !answered.length) {
      return `<section class="panel vs-step"><div class="vs-step-head"><h2>Phản hồi của quản lý</h2></div><p class="cell-sub">Chưa có phản hồi.</p></section>`;
    }
    const R = v.review && K.RESULTS[v.review.result];
    return `
      <section class="panel vs-step vs-feedback">
        <div class="vs-step-head"><h2>Phản hồi của quản lý</h2></div>
        ${v.review ? `<div class="vs-fb-row">${ui.badge(`Đánh giá: ${R.label}`, R.kind)}<span class="cell-sub">${ui.esc(v.review.by)} · ${fmtDate(v.review.at)}</span></div>
          ${v.review.note ? `<p>${ui.esc(v.review.note)}</p>` : ''}` : ''}
        ${bad.length ? `<p class="strong">${bad.length} ảnh không đạt</p><ul class="vs-tasks">${bad.map((p) => `
          <li class="vs-task vs-fb-photo"><div class="vs-thumbs">${thumbs([p.id], false)}</div>
            <div><span class="strong">${ui.esc(p.label)}</span><br><span>${ui.esc(p.review.reason)}</span>${p.review.note ? `<br><span class="cell-sub">${ui.esc(p.review.note)}</span>` : ''}</div></li>`).join('')}</ul>` : ''}
        ${answered.map((p) => `<div class="vs-fb-reply">${ui.icon('reply')}<div><span class="cell-sub">Đề xuất: “${ui.esc(p.note)}”</span><br>${ui.esc(p.response)}<br><span class="cell-sub">${ui.esc(p.respondedBy)} · ${fmtDate(p.respondedAt)}</span></div></div>`).join('')}
      </section>`;
  }

  function renderDoneSummary(c, v, tasks) {
    const flags = v.flags || [];
    const intel = cat().intel.filter((t) => v.intel[t.id] && ((v.intel[t.id].photos || []).length || (v.intel[t.id].note || '').trim()));
    return `
      <section class="panel vs-step">
        <div class="vs-step-head"><span class="vs-num is-done">${ui.icon(v.autoClosed ? 'alarm-clock' : 'check')}</span>
          <h2>${v.autoClosed ? `Quên check-out: hệ thống tự đóng lúc ${fmtTime(v.checkOut.at)}` : `Check-out lúc ${fmtTime(v.checkOut.at)}`}</h2>
          <span class="cell-sub">${v.autoClosed ? 'Không ghi nhận thời gian ở điểm bán' : `${n(v.minutes)} phút tại điểm bán`}</span></div>
        ${flags.length ? `<div class="vs-flags">${flags.map((f) => ui.badge(f.text, f.level)).join('')}</div>` : `<div class="vs-flags">${ui.badge('Không có cảnh báo', 'ok')}</div>`}
      </section>
      ${feedbackHtml(v)}
      <section class="panel vs-step">
        <div class="vs-step-head"><h2>Công việc</h2></div>
        <ul class="vs-tasks">${tasks.map((t) => taskCard(t, v.tasks[t.id], false)).join('')}</ul>
      </section>
      ${intel.length ? `<section class="panel vs-step"><div class="vs-step-head"><h2>Thông tin thị trường</h2></div>
        <ul class="vs-tasks">${intel.map((t) => `<li class="vs-task"><span class="strong">${ui.esc(t.name)}</span>
          <div class="vs-thumbs">${thumbs(v.intel[t.id].photos, false)}</div>${v.intel[t.id].note ? `<p>${ui.esc(v.intel[t.id].note)}</p>` : ''}</li>`).join('')}</ul></section>` : ''}
      ${v.proposals.length ? `<section class="panel vs-step"><div class="vs-step-head"><h2>Đề xuất của khách</h2></div>
        <ul class="vs-tasks">${v.proposals.map((p) => `<li class="vs-task"><span class="strong">${ui.esc((cat().proposals.find((x) => x.id === p.typeId) || {}).name || 'Đề xuất')}</span>
          <p>${ui.esc(p.note)}</p>${p.photos.length ? `<div class="vs-thumbs">${thumbs(p.photos, false)}</div>` : ''}</li>`).join('')}</ul></section>` : ''}`;
  }

  function render() {
    if (state.view === 'visit') renderVisit(); else renderToday();
  }

  // ── Hành động ───────────────────────────────────────────────
  async function locateMe(target = 30) {
    state.locating = 'Đang lấy vị trí GPS…';
    render();
    try {
      state.pos = await DMS.geo.locate({
        accuracy: target,
        timeout: 15000,
        onProgress: (p) => {
          state.locating = `Đang lấy vị trí GPS… sai số ${p.acc} m`;
          const el = ROOT.querySelector('.vs-busy, .vs-gps .cell-sub');
          if (el) el.lastChild.textContent = state.locating;
        },
      });
      return state.pos;
    } catch (e) {
      ui.toast(e.message, 'err');
      return null;
    } finally {
      state.locating = '';
    }
  }

  function newVisit(code, c, pos) {
    return {
      id: DMS.visits.newId(),
      rep: code,
      customerId: c.id,
      date: today(),
      planned: plannedCustomers(code).list.some((x) => x.id === c.id),
      status: 'open',
      checkIn: { at: new Date().toISOString(), lat: pos.lat, lng: pos.lng, acc: pos.acc, dist: null, photo: null, relocated: false },
      tasks: {},
      intel: {},
      proposals: [],
      photoFlags: [],
    };
  }

  async function doCheckIn() {
    const code = DMS.visits.actingRep();
    const c = DATA.index.get(state.custId);
    const s = cat().settings;
    const pos = await locateMe(Math.min(30, s.relocateAccuracy));
    if (!pos) { render(); return; }
    const dist = c.lat != null ? DMS.geo.meters(pos, c) : null;
    const far = dist == null || dist > s.relocateMeters;
    if (far && s.relocateRequired) {
      state.reloc = { pos, dist };
      render();
      return;
    }
    state.reloc = null;
    const v = newVisit(code, c, pos);
    v.checkIn.dist = dist;
    if (far) {
      // Đang tắt bắt buộc định vị lại: vẫn cho check-in, gắn cảnh báo cho quản lý
      v.checkIn.far = true;
      ui.toast(dist == null ? 'Khách chưa có tọa độ. Vẫn cho check-in, lượt thăm sẽ có cảnh báo.'
        : `Bạn đang cách tọa độ khách ${DMS.geo.fmtDistance(dist)} (quá ${s.relocateMeters} m). Vẫn cho check-in, lượt thăm sẽ có cảnh báo.`, 'warn');
    }
    const photo = await takePhoto(v, c, 'storefront', 'Ảnh mặt tiền điểm bán');
    if (!photo) { ui.toast('Cần chụp ảnh mặt tiền để check-in.', 'warn'); render(); return; }
    v.checkIn.photo = photo;
    DMS.visits.save(v);
    DMS.audit.log('visit.checkin', { visitId: v.id, rep: code, customerId: c.id, lat: pos.lat, lng: pos.lng, acc: pos.acc, dist });
    ui.toast('Đã check-in', 'ok');
    render();
  }

  async function doRelocate() {
    const code = DMS.visits.actingRep();
    const c = DATA.index.get(state.custId);
    const { pos, dist } = state.reloc;
    const v = newVisit(code, c, pos);
    const photo = await takePhoto(v, c, 'storefront', 'Ảnh mặt tiền (định vị lại)');
    if (!photo) { ui.toast('Cần chụp ảnh mặt tiền để định vị lại.', 'warn'); return; }
    const entry = DMS.visits.relocate(c, pos, {
      visitId: v.id, photo, rep: code,
      reason: dist == null ? 'Khách chưa có tọa độ' : `Lệch ${dist} m so với tọa độ đã lưu`,
    });
    Object.assign(v.checkIn, { photo, dist, relocated: true, geoLogId: entry.id });
    DMS.visits.save(v);
    DMS.audit.log('visit.checkin', { visitId: v.id, rep: code, customerId: c.id, lat: pos.lat, lng: pos.lng, acc: pos.acc, dist, relocated: true });
    state.reloc = null;
    ui.toast('Đã lưu tọa độ mới và check-in', 'ok');
    render();
  }

  function computeFlags(c, v) {
    const s = cat().settings;
    const flags = [];
    if (v.checkIn.relocated) {
      flags.push({ code: 'relocated', level: 'info', text: v.checkIn.dist != null ? `Định vị lại tọa độ (lệch ${DMS.geo.fmtDistance(v.checkIn.dist)})` : 'Định vị tọa độ lần đầu' });
    }
    if (v.checkIn.far) {
      flags.push({ code: 'checkin-far', level: 'warn', text: v.checkIn.dist == null
        ? 'Check-in khi khách chưa có tọa độ'
        : `Check-in cách tọa độ khách ${DMS.geo.fmtDistance(v.checkIn.dist)} (quá ${s.relocateMeters} m)` });
    }
    if (!v.planned) flags.push({ code: 'unplanned', level: 'info', text: 'Ngoài kế hoạch' });
    if (v.checkIn.acc > s.weakAccuracy) flags.push({ code: 'gps-weak', level: 'warn', text: `GPS sai số lớn khi check-in (${v.checkIn.acc} m)` });
    if (v.minutes < s.minMinutes) flags.push({ code: 'short', level: 'warn', text: `Ở điểm bán ${v.minutes} phút (tối thiểu ${s.minMinutes})` });
    if (v.checkOut.dist > s.relocateMeters) flags.push({ code: 'checkout-far', level: 'err', text: `Check-out cách check-in ${DMS.geo.fmtDistance(v.checkOut.dist)}` });

    // Di chuyển bất thường so với lượt thăm trước trong ngày
    const prev = todayVisits(v.rep).filter((x) => x.status === 'done' && !x.autoClosed && x.id !== v.id && x.checkOut.at < v.checkIn.at)
      .sort((a, b) => b.checkOut.at.localeCompare(a.checkOut.at))[0];
    if (prev) {
      const km = DMS.geo.meters(prev.checkOut, v.checkIn) / 1000;
      const hours = Math.max(1 / 60, (new Date(v.checkIn.at) - new Date(prev.checkOut.at)) / 3600000);
      const kmh = km / hours;
      if (km > 1 && kmh > s.maxSpeedKmh) flags.push({ code: 'speed', level: 'err', text: `Di chuyển bất thường: ${km.toFixed(1)} km trong ${Math.round(hours * 60)} phút` });
    }
    // Tọa độ trùng khít với lượt thăm khách khác (dấu hiệu giả lập vị trí)
    const key = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
    const same = DMS.visits.all().find((x) => x.id !== v.id && x.customerId !== v.customerId && x.checkIn && key(x.checkIn) === key(v.checkIn));
    if (same) flags.push({ code: 'same-coords', level: 'err', text: 'Tọa độ check-in trùng khít với lượt thăm khách khác' });
    const dupOther = (v.photoFlags || []).filter((f) => f.otherCustomer).length;
    const dupSame = (v.photoFlags || []).length - dupOther;
    if (dupOther) flags.push({ code: 'dup-photo', level: 'err', text: `${dupOther} ảnh giống ảnh chụp ở khách hàng khác` });
    if (dupSame) flags.push({ code: 'dup-photo-same', level: 'warn', text: `${dupSame} ảnh giống ảnh lượt trước của khách này` });
    const recent = DMS.visits.geoLog().filter((g) => g.customerId === c.id && Date.now() - new Date(g.at) < 30 * 864e5);
    if (recent.length >= 2) flags.push({ code: 'relocate-repeat', level: 'warn', text: `Khách bị định vị lại ${recent.length} lần trong 30 ngày` });
    return flags;
  }

  async function doCheckOut() {
    const c = DATA.index.get(state.custId);
    const v = visitOf(DMS.visits.actingRep(), c.id);
    const s = cat().settings;
    if (missingRequired(c, v).length) return;
    const minutes = Math.round((Date.now() - new Date(v.checkIn.at)) / 60000);
    if (minutes < s.minMinutes && !window.confirm(`Bạn mới ở điểm bán ${minutes} phút (tối thiểu ${s.minMinutes} phút). Lượt thăm sẽ bị gắn cảnh báo. Vẫn check-out?`)) return;
    const pos = await locateMe(50);
    if (!pos) { render(); return; }
    v.checkOut = { at: new Date().toISOString(), lat: pos.lat, lng: pos.lng, acc: pos.acc, dist: DMS.geo.meters(pos, v.checkIn) };
    v.minutes = minutes;
    v.status = 'done';
    v.flags = computeFlags(c, v);
    DMS.visits.save(v);
    DMS.audit.log('visit.checkout', { visitId: v.id, rep: v.rep, customerId: c.id, minutes, flags: v.flags.map((f) => f.code) });
    ui.toast(`Đã check-out ${c.name}`, 'ok');
    state.view = 'today';
    state.custId = null;
    state.prop = null;
    render();
    window.scrollTo(0, 0);
  }

  /** Ghi giá trị theo đường dẫn "tasks.<id>.photos" vào lượt thăm / nháp đề xuất. */
  function pathRef(v, path) {
    const parts = path.split('.');
    if (parts[0] === 'prop') return { obj: state.prop, key: parts[1] };
    const group = v[parts[0]];
    group[parts[1]] = group[parts[1]] || {};
    return { obj: group[parts[1]], key: parts[2] };
  }

  async function shoot(path, title) {
    const c = DATA.index.get(state.custId);
    const v = visitOf(DMS.visits.actingRep(), c.id);
    const id = await takePhoto(v, c, path.split('.')[0], title);
    if (!id) return;
    const fresh = visitOf(DMS.visits.actingRep(), c.id);
    fresh.photoFlags = v.photoFlags;
    const { obj, key } = pathRef(fresh, path);
    obj[key] = [...(obj[key] || []), id];
    DMS.visits.save(fresh);
    render();
  }

  function voice(path) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'vi-VN';
    rec.interimResults = false;
    const field = ROOT.querySelector(`[data-text="${path}"]`);
    ui.toast('Đang nghe… hãy nói nội dung ghi chú', 'info');
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      field.value = `${field.value ? `${field.value.trim()} ` : ''}${text}`;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    };
    rec.onerror = () => ui.toast('Không nhận được giọng nói. Hãy thử lại hoặc gõ phím.', 'warn');
    rec.start();
  }

  // ── Màn hình ────────────────────────────────────────────────
  function renderScreen(el) {
    DATA = DMS.customerData && DMS.customerData.load();
    if (!DATA) {
      el.innerHTML = `<div class="note err">Chưa có dữ liệu khách hàng. Chạy <code>python tools/import_dm_kh.py</code>.</div>`;
      return;
    }
    el.innerHTML = '<div class="vs" id="vs-root"></div>';
    ROOT = el.querySelector('#vs-root');
    render();
    if (!state.pos && DMS.visits.actingRep()) locateMe(100).then(() => render());

    let textTimer;
    el.addEventListener('input', (e) => {
      if (e.target.id === 'vs-q') {
        clearTimeout(textTimer);
        textTimer = setTimeout(() => {
          state.q = e.target.value;
          const code = DMS.visits.actingRep();
          renderToday();
          const input = ROOT.querySelector('#vs-q');
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
          void code;
        }, 200);
        return;
      }
      const path = e.target.dataset.text;
      if (!path) return;
      if (path.startsWith('prop.')) { state.prop.note = e.target.value; return; }
      clearTimeout(textTimer);
      const value = e.target.value;
      textTimer = setTimeout(() => {
        const v = visitOf(DMS.visits.actingRep(), state.custId);
        if (!v || v.status !== 'open') return;
        const { obj, key } = pathRef(v, path);
        obj[key] = value;
        DMS.visits.save(v);
        if (path.startsWith('tasks.')) {
          // cập nhật trạng thái nút check-out mà không vẽ lại ô đang gõ
          const c = DATA.index.get(state.custId);
          const btn = ROOT.querySelector('[data-checkout]');
          if (btn) btn.disabled = missingRequired(c, v).length > 0;
        }
      }, 300);
    });

    el.addEventListener('change', (e) => {
      if (e.target.id === 'vs-rep') {
        DMS.visits.setActingRep(e.target.value);
        state.q = '';
        render();
        if (e.target.value && !state.pos) locateMe(100).then(() => render());
      } else if (e.target.dataset.confirm) {
        const v = visitOf(DMS.visits.actingRep(), state.custId);
        v.tasks[e.target.dataset.confirm] = { ...(v.tasks[e.target.dataset.confirm] || {}), done: e.target.checked };
        DMS.visits.save(v);
        render();
      } else if (e.target.id === 'vs-prop-type') {
        state.prop.typeId = e.target.value;
      }
    });

    el.addEventListener('click', async (e) => {
      const t = (s) => e.target.closest(s);
      if (t('[data-open]')) {
        state.custId = t('[data-open]').dataset.open;
        state.view = 'visit';
        state.reloc = null;
        state.prop = null;
        render();
        window.scrollTo(0, 0);
      } else if (t('[data-back]')) {
        state.view = 'today';
        state.pastId = null;
        state.reloc = null;
        render();
      } else if (t('[data-locate]')) {
        await locateMe(30);
        render();
      } else if (t('[data-checkin]')) {
        await doCheckIn();
      } else if (t('[data-relocate]')) {
        await doRelocate();
      } else if (t('[data-cancel-reloc]')) {
        state.reloc = null;
        render();
      } else if (t('[data-shot]')) {
        const b = t('[data-shot]');
        await shoot(b.dataset.shot, b.dataset.title);
      } else if (t('[data-del-photo]')) {
        const b = t('[data-del-photo]');
        if (!window.confirm('Xóa ảnh này?')) return;
        const id = b.dataset.delPhoto;
        if (b.dataset.path.startsWith('prop.')) {
          state.prop.photos = state.prop.photos.filter((x) => x !== id);
        } else {
          const v = visitOf(DMS.visits.actingRep(), state.custId);
          const { obj, key } = pathRef(v, b.dataset.path);
          obj[key] = (obj[key] || []).filter((x) => x !== id);
          v.photoFlags = (v.photoFlags || []).filter((f) => f.photo !== id);
          DMS.visits.save(v);
        }
        await DMS.photos.remove(id);
        DMS.audit.log('visit.photo-delete', { photo: id, customerId: state.custId });
        render();
      } else if (t('[data-voice]')) {
        voice(t('[data-voice]').dataset.voice);
      } else if (t('[data-new-prop]')) {
        state.prop = { typeId: (cat().proposals.find((x) => x.active) || {}).id, note: '', photos: [] };
        render();
        ROOT.querySelector('#vs-prop-note').focus();
      } else if (t('[data-cancel-prop]')) {
        for (const id of state.prop.photos) await DMS.photos.remove(id);
        state.prop = null;
        render();
      } else if (t('[data-save-prop]')) {
        if (!state.prop.note.trim()) { ui.toast('Hãy nhập nội dung đề xuất.', 'warn'); return; }
        const v = visitOf(DMS.visits.actingRep(), state.custId);
        v.proposals.push({ id: `pr-${Date.now().toString(36)}`, typeId: state.prop.typeId, note: state.prop.note.trim(), photos: state.prop.photos, at: new Date().toISOString(), status: 'new' });
        DMS.visits.save(v);
        state.prop = null;
        ui.toast('Đã lưu đề xuất', 'ok');
        render();
      } else if (t('[data-del-prop]')) {
        if (!window.confirm('Xóa đề xuất này?')) return;
        const v = visitOf(DMS.visits.actingRep(), state.custId);
        v.proposals = v.proposals.filter((p) => p.id !== t('[data-del-prop]').dataset.delProp);
        DMS.visits.save(v);
        render();
      } else if (t('[data-mailed]')) {
        DMS.visits.updateGeoLog(t('[data-mailed]').dataset.mailed, { mailedAt: new Date().toISOString() });
        setTimeout(render, 300);
      } else if (t('[data-checkout]')) {
        await doCheckOut();
      }
    });
  }

  /** Mở một lượt thăm đã xong (kể cả ngày trước) để NVKD xem phản hồi của quản lý. */
  DMS.visitScreen = {
    openPast(id) {
      const v = DMS.visits.get(id);
      if (!v) return;
      state.pastId = id;
      state.custId = v.customerId;
      state.view = 'visit';
      state.reloc = null;
      state.prop = null;
    },
  };

  router.register('/tham-vieng', {
    title: 'Thăm viếng',
    icon: 'map-pinned',
    roles: ['admin', 'nvkd'],
    render: renderScreen,
  });
})();
