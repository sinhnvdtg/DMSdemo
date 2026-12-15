/* ============================================================
   DMS.router — hash router (#/duong-dan), chạy được khi mở file trực tiếp
   ============================================================ */
window.DMS = window.DMS || {};

DMS.router = (function () {
  'use strict';

  const routes = {};
  let onChange = () => {};

  /**
   * Đăng ký một màn hình.
   * @param {string} path  ví dụ '/khach-hang'
   * @param {{title:string, icon:string, roles:string[], render:(el:HTMLElement)=>void}} def
   */
  function register(path, def) {
    routes[path] = { path, ...def };
  }

  function current() {
    const path = location.hash.replace(/^#/, '') || '/';
    return routes[path] ? path : null;
  }

  function go(path) {
    location.hash = path;
  }

  function start(handler) {
    onChange = handler;
    window.addEventListener('hashchange', () => onChange(current()));
    onChange(current());
  }

  return { register, routes, current, go, start };
})();
