/* ============================================================
   DMS.ui — helpers hiển thị dùng chung
   ============================================================ */
window.DMS = window.DMS || {};

DMS.ui = (function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  /** Thoát ký tự HTML cho mọi dữ liệu chèn vào template. */
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  }

  /** Biểu tượng Lucide; được vẽ bởi refreshIcons() sau khi render. */
  function icon(name, cls = '') {
    return `<i data-lucide="${esc(name)}" class="icon ${esc(cls)}" aria-hidden="true"></i>`;
  }

  function refreshIcons() {
    if (window.lucide) window.lucide.createIcons();
  }

  /** Trạng thái → kiểu badge + biểu tượng (BRAND.md mục 1.2). */
  const STATUS = {
    ok:   { cls: 'badge-ok',   icon: 'circle-check' },
    warn: { cls: 'badge-warn', icon: 'triangle-alert' },
    info: { cls: 'badge-info', icon: 'info' },
    err:  { cls: 'badge-err',  icon: 'circle-x' },
    neutral: { cls: 'badge-neutral', icon: 'circle' },
  };

  function badge(text, kind = 'neutral') {
    const s = STATUS[kind] || STATUS.neutral;
    return `<span class="badge ${s.cls}">${icon(s.icon)}${esc(text)}</span>`;
  }

  /** Toast góc phải trên, tự ẩn sau 4 giây. */
  function toast(message, kind = 'ok') {
    let stack = document.querySelector('.toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      stack.setAttribute('role', 'status');
      document.body.appendChild(stack);
    }
    const s = STATUS[kind] || STATUS.info;
    const el = document.createElement('div');
    el.className = `toast ${s.cls}`;
    el.innerHTML = `${icon(s.icon)}<span>${esc(message)}</span>`;
    stack.appendChild(el);
    refreshIcons();
    setTimeout(() => el.remove(), 4000);
  }

  function initials(name) {
    return String(name || '?').trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase();
  }

  return { esc, icon, refreshIcons, badge, toast, initials };
})();
