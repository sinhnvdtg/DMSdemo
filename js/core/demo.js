/* ============================================================
   DMS.demo — tạo / xóa dữ liệu thử cho chức năng giám sát
   Tạo lượt thăm đã check-out của vài NVKD trong 6 ngày gần đây,
   kèm ảnh vẽ minh họa, cảnh báo đủ loại, thông tin thị trường và
   đề xuất của khách. Mọi bản ghi có demo: true để xóa sạch về sau.
   ============================================================ */
window.DMS = window.DMS || {};

DMS.demo = (function () {
  'use strict';

  const PROPOSALS = [
    'Khách đề nghị giao hàng trước 9 giờ sáng để kịp bán buổi sáng',
    'Xin thêm kệ trưng bày và thay bảng hiệu đã bạc màu',
    'Đề nghị gia hạn công nợ thêm 15 ngày cho đơn tháng này',
    'Khách hỏi mẫu sản phẩm mới, muốn nhận hàng mẫu trưng bày',
    'Đề nghị hỗ trợ chương trình khuyến mãi dịp cuối năm',
  ];
  const INTEL = [
    'Đối thủ giảm giá 5% cho đơn trên 50 thùng',
    'Đối thủ tặng kệ trưng bày cho đại lý mới',
    'Sản phẩm đối thủ được bày ngay quầy thu ngân',
  ];

  // Số giả ngẫu nhiên có hạt giống: mỗi lần tạo ra cùng một bộ dữ liệu
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function canvasPhoto(seed, lines) {
    const c = document.createElement('canvas');
    c.width = 800; c.height = 600;
    const g = c.getContext('2d');
    const r = rng(seed);
    const hue = Math.floor(r() * 360);
    const grad = g.createLinearGradient(0, 0, 800, 600);
    grad.addColorStop(0, `hsl(${hue},45%,${35 + r() * 20}%)`);
    grad.addColorStop(1, `hsl(${(hue + 60 + r() * 120) % 360},50%,${25 + r() * 25}%)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 800, 600);
    for (let k = 0; k < 7; k++) {
      g.fillStyle = `hsla(${Math.floor(r() * 360)},60%,${30 + r() * 50}%,.85)`;
      g.fillRect(r() * 700, r() * 450, 60 + r() * 220, 40 + r() * 160);
    }
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.fillRect(0, 520, 800, 80);
    g.fillStyle = '#fff';
    g.font = '600 22px "Be Vietnam Pro", sans-serif';
    lines.forEach((t, k) => g.fillText(t, 16, 552 + k * 28, 770));
    g.font = '700 30px "Be Vietnam Pro", sans-serif';
    g.fillText('ẢNH MINH HỌA (DỮ LIỆU THỬ)', 16, 48);
    return c;
  }

  async function savePhoto(seed, lines, meta) {
    const c = canvasPhoto(seed, lines);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.75));
    const id = `ph-demo-${seed.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const hash = DMS.photos.hashCanvas(c, 80);
    await DMS.photos.put({ id, blob, hash, at: meta.at, visitId: meta.visitId, customerId: meta.customerId, rep: meta.rep, kind: meta.kind, demo: true });
    return id;
  }

  function pickReps(D) {
    const out = [];
    const regions = new Set();
    for (let ri = 0; ri < D.reps.length && out.length < 3; ri++) {
      const custs = D.rows.filter((c) => c.rep === ri && c.active && c.lat != null && c.route >= 0);
      if (custs.length < 8) continue;
      const region = custs[0].region;
      if (regions.has(region)) continue;
      regions.add(region);
      out.push({ code: D.reps[ri].code, name: D.reps[ri].name, custs });
    }
    return out;
  }

  async function create(onProgress) {
    const D = DMS.customerData.load();
    const cat = DMS.catalog.get();
    const tasks = cat.tasks.filter((t) => t.active);
    const reps = pickReps(D);
    const r = rng(20261215);
    const visits = [];
    const dayOffsets = [-5, -3, -1, 0];
    let seed = 1;
    let firstStorefront = null; // để tạo một ca "ảnh trùng ở khách khác"
    const total = reps.length * dayOffsets.length * 2;
    let made = 0;

    for (const rep of reps) {
      for (const off of dayOffsets) {
        const day = new Date();
        day.setDate(day.getDate() + off);
        const date = DMS.visits.dateKey(day);
        for (let k = 0; k < 2; k++) {
          const c = rep.custs[Math.floor(r() * rep.custs.length)];
          const start = new Date(day);
          start.setHours(8 + k * 2 + Math.floor(r() * 2), Math.floor(r() * 60), 0, 0);
          const scenario = ['normal', 'normal', 'short', 'speed', 'dup', 'weak', 'far', 'relocated'][(made + Math.floor(r() * 3)) % 8];
          const minutes = scenario === 'short' ? 2 : 8 + Math.floor(r() * 25);
          const end = new Date(start.getTime() + minutes * 60000);
          const id = `v-demo-${(made + 1).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
          const meta = { at: start.toISOString(), visitId: id, customerId: c.id, rep: rep.code };
          const stamp = (label) => [`${start.toLocaleString('vi-VN')} · ${label}`, `KH ${c.id} · ${c.name}`.slice(0, 60)];
          const acc = scenario === 'weak' ? 180 : 8 + Math.floor(r() * 20);
          const jitter = () => (r() - 0.5) * 0.0015;
          const v = {
            id, demo: true, rep: rep.code, customerId: c.id, date, planned: r() > 0.15,
            status: 'done',
            checkIn: { at: start.toISOString(), lat: c.lat + jitter(), lng: c.lng + jitter(), acc, dist: Math.floor(r() * 120), photo: null, relocated: scenario === 'relocated' },
            tasks: {}, intel: {}, proposals: [], photoFlags: [],
            checkOut: null, minutes, flags: [],
          };
          // Ảnh mặt tiền (ca "dup": dùng lại đúng hình mặt tiền của khách khác)
          const sfSeed = scenario === 'dup' && firstStorefront ? firstStorefront.seed : seed++;
          v.checkIn.photo = await savePhoto(sfSeed, stamp('Mặt tiền'), { ...meta, kind: 'storefront' });
          if (scenario === 'dup' && firstStorefront) {
            v.photoFlags.push({ photo: v.checkIn.photo, similarTo: [firstStorefront.id], otherCustomer: true, at: meta.at });
          }
          if (!firstStorefront) firstStorefront = { seed: sfSeed, id: v.checkIn.photo };

          for (const t of tasks) {
            const min = Math.max(1, t.minPhotos || 1);
            if (t.type === 'photo') {
              v.tasks[t.id] = { photos: [] };
              for (let p = 0; p < min; p++) v.tasks[t.id].photos.push(await savePhoto(seed++, stamp(t.name), { ...meta, kind: 'tasks' }));
            } else if (t.type === 'before_after') {
              if (!t.required && r() < 0.6) continue;
              v.tasks[t.id] = { before: [await savePhoto(seed++, stamp(`${t.name} — trước`), { ...meta, kind: 'tasks' })],
                after: [await savePhoto(seed++, stamp(`${t.name} — sau`), { ...meta, kind: 'tasks' })] };
            } else if (t.type === 'confirm') {
              v.tasks[t.id] = { done: true };
            } else if (t.type === 'text') {
              v.tasks[t.id] = { text: 'Đã kiểm tra' };
            }
          }
          if (r() < 0.5) {
            const it = cat.intel[Math.floor(r() * cat.intel.length)];
            v.intel[it.id] = { photos: [await savePhoto(seed++, stamp(it.name), { ...meta, kind: 'intel' })], note: INTEL[Math.floor(r() * INTEL.length)] };
          }
          if (r() < 0.45 || off === -5) {
            const pt = cat.proposals[Math.floor(r() * cat.proposals.length)];
            const photos = r() < 0.4 ? [await savePhoto(seed++, stamp('Đề xuất'), { ...meta, kind: 'prop' })] : [];
            v.proposals.push({ id: `pr-demo-${made}`, typeId: pt.id, note: PROPOSALS[Math.floor(r() * PROPOSALS.length)], photos, at: end.toISOString(), status: 'new' });
          }
          const farOut = scenario === 'far';
          v.checkOut = { at: end.toISOString(), lat: v.checkIn.lat + (farOut ? 0.006 : jitter() / 3), lng: v.checkIn.lng, acc: 12, dist: farOut ? 660 : Math.floor(r() * 40) };

          // Cảnh báo theo đúng quy tắc của màn hình Thăm viếng
          const s = cat.settings;
          if (v.checkIn.relocated) v.flags.push({ code: 'relocated', level: 'info', text: 'Định vị lại tọa độ (lệch 420 m)' });
          if (!v.planned) v.flags.push({ code: 'unplanned', level: 'info', text: 'Ngoài kế hoạch' });
          if (acc > s.weakAccuracy) v.flags.push({ code: 'gps-weak', level: 'warn', text: `GPS sai số lớn khi check-in (${acc} m)` });
          if (minutes < s.minMinutes) v.flags.push({ code: 'short', level: 'warn', text: `Ở điểm bán ${minutes} phút (tối thiểu ${s.minMinutes})` });
          if (farOut) v.flags.push({ code: 'checkout-far', level: 'err', text: 'Check-out cách check-in 660 m' });
          if (scenario === 'speed') v.flags.push({ code: 'speed', level: 'err', text: 'Di chuyển bất thường: 24.6 km trong 6 phút' });
          if (v.photoFlags.length) v.flags.push({ code: 'dup-photo', level: 'err', text: '1 ảnh giống ảnh chụp ở khách hàng khác' });

          visits.push(v);
          made += 1;
          if (onProgress) onProgress(made, total);
        }
      }
    }
    const all = DMS.visits.all();
    DMS.store.set('visits', [...all, ...visits]);
    DMS.audit.log('demo.create', { visits: visits.length, reps: reps.map((x) => x.code) });
    return { visits: visits.length, reps: reps.map((x) => x.name) };
  }

  async function clear() {
    const all = DMS.visits.all();
    const demoIds = new Set(all.filter((v) => v.demo).map((v) => v.id));
    const hashes = await DMS.photos.hashes();
    for (const p of hashes) if (demoIds.has(p.visitId) || p.id.startsWith('ph-demo-')) await DMS.photos.remove(p.id);
    DMS.store.set('visits', all.filter((v) => !v.demo));
    DMS.audit.log('demo.clear', { visits: demoIds.size });
    return demoIds.size;
  }

  function count() { return DMS.visits.all().filter((v) => v.demo).length; }

  return { create, clear, count };
})();
