/* ============================================================
   DMS — khởi động app, khung giao diện và menu theo vai trò
   ============================================================ */
(function () {
  'use strict';

  const { ui, router, session } = DMS;

  /**
   * Danh sách chức năng. Mỗi chức năng khi được làm sẽ có file riêng
   * trong js/modules/ và gọi DMS.router.register() với cùng đường dẫn,
   * thay cho màn hình "chưa xây dựng" bên dưới.
   */
  const MODULES = [
    { section: 'Tổng quan' },
    { path: '/', title: 'Trang chủ', icon: 'layout-dashboard', roles: ['admin', 'gdkv', 'nvkd'], mobile: true },
    { section: 'Thực hiện' },
    { path: '/tham-vieng', title: 'Thăm viếng', short: 'Thăm viếng', icon: 'map-pinned', roles: ['admin', 'nvkd'], mobile: true },
    { path: '/lich', title: 'Lịch thăm viếng', short: 'Lịch', icon: 'calendar-days', roles: ['admin', 'gdkv', 'nvkd'], mobile: true },
    { section: 'Quản lý' },
    { path: '/khach-hang', title: 'Khách hàng', icon: 'store', roles: ['admin', 'gdkv', 'nvkd'] },
    { path: '/tuyen', title: 'Tuyến', icon: 'route', roles: ['admin', 'gdkv'] },
    { path: '/nhan-vien', title: 'Nhân viên KD', icon: 'users', roles: ['admin', 'gdkv'] },
    { section: 'Giám sát' },
    { path: '/giam-sat', title: 'Giám sát thăm viếng', short: 'Giám sát', icon: 'radar', roles: ['admin', 'gdkv'], mobile: true },
    { path: '/duyet-anh', title: 'Duyệt ảnh', icon: 'images', roles: ['admin', 'gdkv'] },
    { path: '/xem-anh', title: 'Xem ảnh', icon: 'image', roles: ['admin', 'gdkv', 'nvkd'] },
    { path: '/de-xuat', title: 'Đề xuất khách hàng', icon: 'message-square-text', roles: ['admin', 'gdkv'] },
    { path: '/bao-cao', title: 'Báo cáo', icon: 'chart-column', roles: ['admin', 'gdkv'] },
    { section: 'Hệ thống' },
    { path: '/danh-muc', title: 'Danh mục', icon: 'list-checks', roles: ['admin'] },
    { path: '/nguoi-dung', title: 'Người dùng', icon: 'user-cog', roles: ['admin'] },
    { path: '/thong-bao', title: 'Thông báo', icon: 'bell', roles: ['admin', 'gdkv', 'nvkd'], mobile: true },
  ];

  // Đăng ký màn hình "chưa xây dựng" cho mọi chức năng; module thật sẽ ghi đè.
  MODULES.filter((m) => m.path).forEach((m) => {
    if (!router.routes[m.path]) {
      router.register(m.path, { ...m, render: renderPending });
    }
  });

  function sectionOf(path) {
    let section = '';
    for (const m of MODULES) {
      if (m.section) section = m.section;
      else if (m.path === path) return section;
    }
    return '';
  }

  function renderPending(el, route) {
    el.innerHTML = `
      <div class="panel empty">
        ${ui.icon(route.icon)}
        <h2>${ui.esc(route.title)}</h2>
        <p class="muted">Chức năng này chưa được xây dựng.</p>
        ${ui.badge('Chưa làm', 'info')}
      </div>`;
  }

  // ── Khung giao diện ─────────────────────────────────────────
  function navItems() {
    const out = [];
    let pendingSection = null;
    MODULES.forEach((m) => {
      if (m.section) { pendingSection = m.section; return; }
      if (!session.can(m.roles)) return;
      if (pendingSection) { out.push({ section: pendingSection }); pendingSection = null; }
      out.push(m);
    });
    return out;
  }

  function renderShell(activePath) {
    const user = session.user();
    const items = navItems();
    const unread = DMS.notifications && DMS.customerData && DMS.customerData.load() ? DMS.notifications.unread() : 0;
    const count = (m) => (m.path === '/thong-bao' && unread ? `<span class="nav-count" aria-label="${unread} chưa đọc">${unread > 99 ? '99+' : unread}</span>` : '');
    // Thanh dưới (mobile): tối đa 5 ô. Thừa chức năng thì ô cuối là "Thêm" mở danh sách còn lại.
    const allLinks = items.filter((m) => m.path);
    const pri = items.filter((m) => m.mobile);
    const notif = pri.find((m) => m.path === '/thong-bao');
    let mobileItems = pri.slice(0, 5);
    let moreItems = [];
    if (allLinks.length > 5) {
      mobileItems = [...pri.filter((m) => m !== notif).slice(0, notif ? 3 : 4), ...(notif ? [notif] : [])];
      moreItems = allLinks.filter((m) => !mobileItems.includes(m));
    }
    const moreActive = moreItems.some((m) => m.path === activePath);

    const sidebarLinks = items.map((m) => m.section
      ? `<div class="nav-section">${ui.esc(m.section)}</div>`
      : `<a class="nav-item ${m.path === activePath ? 'active' : ''}" href="#${m.path}"
            ${m.path === activePath ? 'aria-current="page"' : ''}>${ui.icon(m.icon)}<span>${ui.esc(m.title)}</span>${count(m)}</a>`
    ).join('');

    const bottomLinks = mobileItems.map((m) => `
      <a class="${m.path === activePath ? 'active' : ''}" href="#${m.path}"
         ${m.path === activePath ? 'aria-current="page"' : ''}>${ui.icon(m.icon)}<span>${ui.esc(m.short || m.title)}</span>${count(m)}</a>`
    ).join('') + (moreItems.length ? `
      <a href="#" class="${moreActive ? 'active' : ''}" data-more-menu aria-haspopup="dialog">${ui.icon('layout-grid')}<span>Thêm</span></a>` : '');

    document.getElementById('app').innerHTML = `
      <div class="shell">
        <aside class="sidebar" aria-label="Menu chính">
          <div class="sidebar-brand">
            <div class="brand-mark">${ui.icon('route')}</div>
            <div>
              <div class="brand-name">HỆ THỐNG DMS</div>
              <div class="brand-sub">Quản lý phân phối</div>
            </div>
          </div>
          <nav class="sidebar-nav">${sidebarLinks}</nav>
          <div class="sidebar-user">
            <div class="avatar">${ui.esc(ui.initials(user.name))}</div>
            <div class="user-meta">
              <span class="strong">${ui.esc(user.name)}</span>
              <span class="label">${ui.esc(session.ROLES[user.role].label)}</span>
              <span class="label">${ui.esc(user.scopeLabel)}</span>
            </div>
            <button class="btn btn-icon btn-ghost sidebar-logout" data-logout title="Đăng xuất" aria-label="Đăng xuất">${ui.icon('log-out')}</button>
          </div>
        </aside>
        <div class="main">
          <header class="topbar">
            <nav class="crumbs" aria-label="Vị trí">
              <span class="crumb-parent">${ui.esc(sectionOf(activePath))}</span>
              <span class="crumb-sep">${ui.icon('chevron-right')}</span>
              <span class="current" id="page-title"></span>
            </nav>
            <div class="topbar-user">
              <span class="topbar-user-meta"><span class="strong">${ui.esc(user.name)}</span>
                <span class="label">${ui.esc(session.ROLES[user.role].label)} · ${ui.esc(user.scopeLabel)}</span></span>
              <button class="btn btn-sm" data-logout>${ui.icon('log-out')}<span>Đăng xuất</span></button>
            </div>
          </header>
          <main class="content" id="view"></main>
        </div>
        <nav class="bottom-nav" aria-label="Menu dưới">${bottomLinks}</nav>
      </div>`;

    const moreBtn = document.querySelector('[data-more-menu]');
    if (moreBtn) moreBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const overlay = document.createElement('div');
      overlay.className = 'more-overlay';
      overlay.innerHTML = `
        <div class="more-sheet" role="dialog" aria-modal="true" aria-label="Chức năng khác">
          <div class="more-head"><span class="strong">Chức năng khác</span>
            <button class="btn btn-icon btn-ghost" data-close aria-label="Đóng">${ui.icon('x')}</button></div>
          <nav class="more-list">${moreItems.map((m) => `
            <a href="#${m.path}" class="${m.path === activePath ? 'active' : ''}">${ui.icon(m.icon)}<span>${ui.esc(m.title)}</span>${count(m)}</a>`).join('')}</nav>
        </div>`;
      document.body.appendChild(overlay);
      ui.refreshIcons();
      const close = () => overlay.remove();
      overlay.addEventListener('click', (ev) => { if (ev.target === overlay || ev.target.closest('[data-close]') || ev.target.closest('a')) close(); });
    });

    document.querySelectorAll('[data-logout]').forEach((b) => b.addEventListener('click', () => {
      if (!window.confirm('Đăng xuất khỏi Hệ thống DMS?')) return;
      session.logout();
      location.hash = '#/';
      location.reload(); // xóa bộ lọc/trạng thái của người trước
    }));
  }

  // ── Đăng nhập ──────────────────────────────────────────────
  function renderLogin() {
    document.title = 'Đăng nhập · Hệ thống DMS';
    const groups = [
      ['admin', 'Quản trị', 'admin'],
      ['gdkv', 'Giám đốc khu vực', 'gdkv + số khu vực, ví dụ gdkv20 = Khu vực 20'],
      ['nvkd', 'Nhân viên kinh doanh', 'mã NVKD, ví dụ 501649'],
    ];
    document.getElementById('app').innerHTML = `
      <div class="login">
        <form class="login-card" id="login-form" novalidate>
          <div class="login-brand">
            <div class="brand-mark">${ui.icon('route')}</div>
            <div><div class="login-name">HỆ THỐNG DMS</div><div class="label">Quản lý phân phối</div></div>
          </div>
          <h1>Đăng nhập</h1>
          <label class="field"><span class="field-label">Tên đăng nhập</span>
            <input class="input" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
          <label class="field"><span class="field-label">Mật khẩu</span>
            <span class="login-pass">
              <input class="input" name="password" type="password" autocomplete="current-password" required>
              <button type="button" class="btn btn-icon btn-ghost" data-toggle-pass aria-label="Hiện mật khẩu">${ui.icon('eye')}</button>
            </span></label>
          <p class="login-error" id="login-error" role="alert" hidden></p>
          <button class="btn btn-primary btn-block" type="submit">Đăng nhập</button>
          <details class="login-help">
            <summary>Tài khoản thử (chạy local)</summary>
            <p class="cell-sub">Mật khẩu chung ghi trong file <code>data/test-accounts.js</code>.</p>
            <ul>${groups.map(([, label, users]) => `<li><span class="strong">${label}</span><span class="cell-sub">${users}</span></li>`).join('')}</ul>
          </details>
        </form>
      </div>`;
    ui.refreshIcons();
    const form = document.getElementById('login-form');
    form.username.focus();
    form.querySelector('[data-toggle-pass]').addEventListener('click', () => {
      form.password.type = form.password.type === 'password' ? 'text' : 'password';
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = document.getElementById('login-error');
      const r = session.login(form.username.value, form.password.value);
      if (typeof r === 'string') {
        err.textContent = r;
        err.hidden = false;
        form.password.value = '';
        form.password.focus();
        return;
      }
      location.reload(); // nạp lại màn hình theo phạm vi của người vừa đăng nhập
    });
  }

  function render(path) {
    if (!session.user()) { renderLogin(); return; }
    const route = path && router.routes[path];
    if (!route || !session.can(route.roles)) {
      router.go('/'); // hashchange sẽ gọi lại render
      return;
    }
    renderShell(route.path);
    document.getElementById('page-title').textContent = route.title;
    document.title = `${route.title} · Hệ thống DMS`;
    route.render(document.getElementById('view'), route);
    ui.refreshIcons();
  }

  // Tự đóng lượt thăm quên check-out khi qua giờ chốt cuối ngày:
  // kiểm tra lúc mở app và mỗi phút; có lượt vừa đóng thì vẽ lại màn hình.
  DMS.visits.closeStale();
  setInterval(() => {
    if (DMS.visits.closeStale() && session.user()) render(router.current());
  }, 60000);

  router.start(render);
})();
