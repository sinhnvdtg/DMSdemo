/* ============================================================
   DMS.camera — chụp ảnh trực tiếp bằng camera trong app
   - Không có nút chọn ảnh từ thư viện (chống up ảnh chụp sẵn).
   - In lên ảnh: giờ chụp, tọa độ, mã khách, NVKD (dải đen ở đáy).
   - Nén JPEG ≤ 1 MB, cạnh dài tối đa 1600 px.
   - Tính dấu vân tay để phát hiện ảnh trùng.
   capture({ title, stamp: [dòng 1, dòng 2…] }) → Promise<{ blob, hash, w, h } | null>
   ============================================================ */
window.DMS = window.DMS || {};

DMS.camera = (function () {
  'use strict';

  const { ui } = DMS;
  const MAX_SIDE = 1600;
  const MAX_BYTES = 1024 * 1024;

  function supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  function toBlob(canvas, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  }

  /** Vẽ khung hình + dải thông tin; trả canvas và chiều cao dải. */
  function compose(video, stamp) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const scale = Math.min(1, MAX_SIDE / Math.max(vw, vh));
    const w = Math.round(vw * scale);
    const h = Math.round(vh * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    g.drawImage(video, 0, 0, w, h);

    const font = Math.max(14, Math.round(w / 45));
    const lineH = Math.round(font * 1.35);
    const band = lineH * stamp.length + Math.round(font * 0.8);
    g.fillStyle = 'rgba(0,0,0,.62)';
    g.fillRect(0, h - band, w, band);
    g.fillStyle = '#fff';
    g.font = `600 ${font}px "Be Vietnam Pro", system-ui, sans-serif`;
    g.textBaseline = 'top';
    stamp.forEach((line, i) => g.fillText(line, Math.round(font * 0.6), h - band + Math.round(font * 0.4) + i * lineH, w - font));
    return { canvas, band };
  }

  async function encode(canvas) {
    let q = 0.82;
    let blob = await toBlob(canvas, q);
    while (blob && blob.size > MAX_BYTES && q > 0.4) {
      q -= 0.12;
      blob = await toBlob(canvas, q);
    }
    return blob;
  }

  function capture({ title = 'Chụp ảnh', stamp = [] } = {}) {
    return new Promise((resolve) => {
      if (!supported()) {
        ui.toast('Thiết bị không hỗ trợ camera trong trình duyệt. Hãy dùng Chrome hoặc Safari trên điện thoại.', 'err');
        resolve(null);
        return;
      }
      let facing = 'environment';
      let stream = null;
      let shot = null; // { canvas, band }

      const overlay = document.createElement('div');
      overlay.className = 'cam-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', title);
      overlay.innerHTML = `
        <div class="cam-top">
          <button class="cam-btn" data-cam="close" aria-label="Đóng">${ui.icon('x')}</button>
          <span class="cam-title">${ui.esc(title)}</span>
          <button class="cam-btn" data-cam="flip" aria-label="Đổi camera trước/sau">${ui.icon('switch-camera')}</button>
        </div>
        <div class="cam-stage">
          <video playsinline muted autoplay></video>
          <img class="cam-preview" alt="Ảnh vừa chụp" hidden>
          <p class="cam-msg" hidden></p>
        </div>
        <div class="cam-bottom">
          <div class="cam-live">
            <button class="cam-shutter" data-cam="shoot" aria-label="Chụp">${''}</button>
          </div>
          <div class="cam-review" hidden>
            <button class="btn cam-retake" data-cam="retake">${ui.icon('rotate-ccw')}Chụp lại</button>
            <button class="btn btn-primary" data-cam="use">Dùng ảnh này</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      ui.refreshIcons();

      const video = overlay.querySelector('video');
      const preview = overlay.querySelector('.cam-preview');
      const msg = overlay.querySelector('.cam-msg');
      const live = overlay.querySelector('.cam-live');
      const review = overlay.querySelector('.cam-review');

      function stop() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; }

      async function start() {
        stop();
        msg.hidden = true;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false,
          });
          video.srcObject = stream;
          await video.play().catch(() => {});
        } catch (e) {
          msg.hidden = false;
          msg.textContent = e && e.name === 'NotAllowedError'
            ? 'Bạn chưa cho phép dùng camera. Hãy bật quyền Camera cho trình duyệt rồi thử lại.'
            : 'Không mở được camera trên thiết bị này.';
        }
      }

      function close(result) {
        stop();
        overlay.remove();
        document.removeEventListener('keydown', onKey);
        resolve(result);
      }
      const onKey = (e) => { if (e.key === 'Escape') close(null); };
      document.addEventListener('keydown', onKey);

      overlay.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-cam]');
        if (!b) return;
        const act = b.dataset.cam;
        if (act === 'close') close(null);
        else if (act === 'flip') { facing = facing === 'environment' ? 'user' : 'environment'; start(); }
        else if (act === 'shoot') {
          if (!video.videoWidth) return;
          const now = new Date();
          const lines = [now.toLocaleString('vi-VN'), ...stamp];
          shot = compose(video, lines);
          preview.src = shot.canvas.toDataURL('image/jpeg', 0.8);
          preview.hidden = false;
          video.hidden = true;
          live.hidden = true;
          review.hidden = false;
          stop();
        } else if (act === 'retake') {
          shot = null;
          preview.hidden = true;
          video.hidden = false;
          live.hidden = false;
          review.hidden = true;
          start();
        } else if (act === 'use' && shot) {
          b.disabled = true;
          const blob = await encode(shot.canvas);
          const hash = DMS.photos.hashCanvas(shot.canvas, shot.band);
          close({ blob, hash, w: shot.canvas.width, h: shot.canvas.height });
        }
      });

      start();
    });
  }

  return { capture, supported };
})();
