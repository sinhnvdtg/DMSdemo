/* ============================================================
   DMS.photos — kho ảnh cục bộ (IndexedDB) + dấu vân tay ảnh
   Mỗi ảnh: { id, blob, hash, at, visitId, customerId, rep, kind }
   hash: dấu vân tay 64 bit (average hash 8×8) để phát hiện ảnh
   trùng / gần trùng, kể cả khi bị nén lại hoặc in thông tin khác.
   ============================================================ */
window.DMS = window.DMS || {};

DMS.photos = (function () {
  'use strict';

  const DB = 'dms-photos';
  const STORE = 'photos';
  let dbp = null;
  const urls = new Map(); // id → object URL (tái sử dụng)

  function db() {
    if (!dbp) {
      dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbp;
  }

  function tx(mode, fn) {
    return db().then((d) => new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const out = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
      t.onerror = () => reject(t.error);
    }));
  }

  function put(photo) { return tx('readwrite', (s) => s.put(photo)); }
  function get(id) { return tx('readonly', (s) => s.get(id)); }
  function remove(id) { urls.delete(id); return tx('readwrite', (s) => s.delete(id)); }

  /** Tất cả dấu vân tay (không kèm ảnh) để so trùng. */
  function hashes() {
    return db().then((d) => new Promise((resolve, reject) => {
      const out = [];
      const req = d.transaction(STORE).objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) { resolve(out); return; }
        const { id, hash, visitId, customerId, rep, at } = cur.value;
        out.push({ id, hash, visitId, customerId, rep, at });
        cur.continue();
      };
      req.onerror = () => reject(req.error);
    }));
  }

  async function url(id) {
    if (urls.has(id)) return urls.get(id);
    const p = await get(id);
    if (!p) return '';
    const u = URL.createObjectURL(p.blob);
    urls.set(id, u);
    return u;
  }

  /** Nạp ảnh vào mọi <img data-photo="id"> trong một vùng. */
  async function hydrate(root) {
    const imgs = [...root.querySelectorAll('img[data-photo]')];
    await Promise.all(imgs.map(async (img) => {
      if (img.src && img.dataset.loaded === img.dataset.photo) return;
      img.src = await url(img.dataset.photo);
      img.dataset.loaded = img.dataset.photo;
    }));
  }

  // ── Dấu vân tay ảnh ─────────────────────────────────────────
  /** Average hash 8×8 trên vùng ảnh, bỏ dải in thông tin ở đáy. */
  function hashCanvas(src, cropBottom = 0) {
    const c = document.createElement('canvas');
    c.width = 8; c.height = 8;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, src.width, src.height - cropBottom, 0, 0, 8, 8);
    const px = g.getImageData(0, 0, 8, 8).data;
    const lum = [];
    for (let i = 0; i < 64; i++) lum.push(px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114);
    const avg = lum.reduce((a, b) => a + b, 0) / 64;
    let bits = '';
    lum.forEach((v) => { bits += v > avg ? '1' : '0'; });
    let hex = '';
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  }

  function distance(a, b) {
    let d = 0;
    for (let i = 0; i < 16; i++) {
      let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
      while (x) { d += x & 1; x >>= 1; }
    }
    return d;
  }

  /**
   * Ảnh cũ giống ảnh mới (khác lượt thăm). Ngưỡng 3/64 bit: ảnh nén lại,
   * cắt nhẹ vẫn bắt được; ảnh khác cảnh hiếm khi trùng tới mức này.
   */
  async function findSimilar(hash, { visitId, max = 3 } = {}) {
    const all = await hashes();
    return all.filter((p) => p.visitId !== visitId && p.hash && distance(p.hash, hash) <= max);
  }

  return { put, get, remove, hashes, url, hydrate, hashCanvas, distance, findSimilar };
})();
