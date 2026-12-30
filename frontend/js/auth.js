/* ==========================================================================
   CampusFind Auth & App Shell Hydration (Sidebar, Topbar, Role Guards)
   ========================================================================== */
(function initAuthShell() {
  function dashboardUrlForRole(role) {
    if (role === 'admin') return '/admin-dashboard.html';
    if (role === 'staff') return '/staff-dashboard.html';
    return '/dashboard.html';
  }

  async function requireAuth({ allowedRoles = null } = {}) {
    const token = CampusAPI.getToken();
    if (!token) {
      window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      return null;
    }

    try {
      const res = await CampusAPI.get('/auth/profile');
      const user = res.data.user;
      localStorage.setItem('campusfind_user', JSON.stringify(user));

      if (allowedRoles && !allowedRoles.includes(user.role)) {
        CampusUI.toast(`Access restricted to: ${allowedRoles.join(', ')}.`, 'warning');
        setTimeout(() => {
          window.location.href = dashboardUrlForRole(user.role);
        }, 700);
        return null;
      }
      return user;
    } catch (_) {
      return null;
    }
  }

  function renderPublicNavbar(activePath = '') {
    const slot = document.getElementById('public-nav-slot');
    if (!slot) return;
    const user = CampusAPI.getCachedUser();
    const isLoggedIn = Boolean(CampusAPI.getToken() && user);

    slot.innerHTML = `
      <header class="public-nav">
        <div class="container public-nav-inner">
          <a href="/" class="brand">
            <span class="brand-mark">${CampusUI.icon('compass', 20)}</span>
            <span>CampusFind<small>Lost &amp; Found Portal</small></span>
          </a>
          <nav class="nav-links" id="public-nav-links">
            <a href="/" class="${activePath === 'home' ? 'active' : ''}">Home</a>
            <a href="/browse.html" class="${activePath === 'browse' ? 'active' : ''}">Browse Items</a>
            <a href="/#how-it-works">How It Works</a>
            <a href="/#statistics">Statistics</a>
          </nav>
          <div class="nav-actions">
            ${
              isLoggedIn
                ? `<a href="${dashboardUrlForRole(user.role)}" class="btn btn-primary btn-sm">${CampusUI.icon('grid', 15)} Dashboard</a>`
                : `<a href="/login.html" class="btn btn-outline btn-sm">Log In</a>
                   <a href="/register.html" class="btn btn-primary btn-sm">Register</a>`
            }
            <button type="button" class="mobile-menu-btn" id="mobile-menu-btn" aria-label="Menu">
              ${CampusUI.icon('menu', 20)}
            </button>
          </div>
        </div>
      </header>
    `;

    const menuBtn = document.getElementById('mobile-menu-btn');
    const navLinks = document.getElementById('public-nav-links');
    if (menuBtn && navLinks) {
      menuBtn.addEventListener('click', () => navLinks.classList.toggle('open'));
    }
  }

  function renderAppShell({ user, pageTitle, activeNav }) {
    const sidebarEl = document.getElementById('app-sidebar');
    const topbarEl = document.getElementById('app-topbar');
    if (!sidebarEl || !topbarEl) return;

    const navItem = (href, key, iconName, label, badgeHtml = '') => `
      <a href="${href}" class="sidebar-link ${activeNav === key ? 'active' : ''}">
        ${CampusUI.icon(iconName, 17)}
        <span>${CampusUI.escapeHtml(label)}</span>
        ${badgeHtml}
      </a>
    `;

    let navHtml = `<div class="nav-section-label">Main</div>`;
    navHtml += navItem('/dashboard.html', 'dashboard', 'grid', 'Student Dashboard');
    navHtml += navItem('/browse.html', 'browse', 'search', 'Browse Found Items');
    navHtml += navItem('/report-lost.html', 'report-lost', 'alert', 'Report Lost Item');
    navHtml += navItem('/report-found.html', 'report-found', 'plusCircle', 'Report Found Item');

    navHtml += `<div class="nav-section-label">My Activity</div>`;
    navHtml += navItem('/my-reports.html', 'my-reports', 'box', 'My Reports');
    navHtml += navItem('/my-claims.html', 'my-claims', 'fileText', 'My Claims');
    navHtml += navItem('/notifications.html', 'notifications', 'bell', 'Notifications', '<span class="count-badge hidden" id="sidebar-notif-badge">0</span>');
    navHtml += navItem('/profile.html', 'profile', 'user', 'My Profile');

    if (user.role === 'staff' || user.role === 'admin') {
      navHtml += `<div class="nav-section-label">Staff Desk</div>`;
      navHtml += navItem('/staff-dashboard.html', 'staff-dashboard', 'shield', 'Staff Dashboard');
      navHtml += navItem('/manage-claims.html', 'manage-claims', 'checkCircle', 'Manage Claims');
      navHtml += navItem('/manage-items.html', 'manage-items', 'box', 'Manage Items');
    }

    if (user.role === 'admin') {
      navHtml += `<div class="nav-section-label">Administration</div>`;
      navHtml += navItem('/admin-dashboard.html', 'admin-dashboard', 'chart', 'Admin Dashboard');
      navHtml += navItem('/manage-users.html', 'manage-users', 'users', 'Manage Users');
      navHtml += navItem('/activity-logs.html', 'activity-logs', 'activity', 'Activity Logs');
    }

    sidebarEl.innerHTML = `
      <div class="sidebar-header">
        <a href="/" class="brand">
          <span class="brand-mark">${CampusUI.icon('compass', 18)}</span>
          <span>CampusFind<small>Campus Portal</small></span>
        </a>
      </div>
      <nav class="sidebar-nav">${navHtml}</nav>
      <div class="sidebar-footer">
        <div class="user-chip">
          <div class="avatar-circle">${CampusUI.initials(user.full_name)}</div>
          <div style="min-width:0">
            <strong>${CampusUI.escapeHtml(user.full_name)}</strong>
            <span>${CampusUI.escapeHtml(user.role_display || user.role)}</span>
          </div>
        </div>
        <button type="button" id="logout-btn" class="btn btn-light btn-sm w-full">
          ${CampusUI.icon('logout', 15)} Sign Out
        </button>
      </div>
    `;

    topbarEl.innerHTML = `
      <div class="topbar-left">
        <button type="button" class="sidebar-toggle" id="sidebar-toggle-btn" aria-label="Toggle Menu">
          ${CampusUI.icon('menu', 19)}
        </button>
        <div class="topbar-title">${CampusUI.escapeHtml(pageTitle)}</div>
      </div>
      <div class="topbar-right">
        ${CampusUI.roleBadge(user.role)}
        <a href="/notifications.html" class="btn btn-outline btn-sm" title="Notifications" style="position:relative">
          ${CampusUI.icon('bell', 16)}
          <span class="count-badge hidden" id="topbar-notif-badge" style="position:absolute;top:-6px;right:-6px;background:#e04747;color:#fff;font-size:0.65rem;padding:1px 6px;border-radius:999px;font-weight:700">0</span>
        </a>
        <a href="/report-lost.html" class="btn btn-primary btn-sm">+ Report Item</a>
      </div>
    `;

    // Mobile sidebar drawer
    let overlay = document.getElementById('sidebar-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'sidebar-overlay';
      overlay.className = 'sidebar-overlay';
      document.body.appendChild(overlay);
    }
    const toggleBtn = document.getElementById('sidebar-toggle-btn');
    toggleBtn?.addEventListener('click', () => {
      sidebarEl.classList.toggle('open');
      overlay.classList.toggle('open');
    });
    overlay.addEventListener('click', () => {
      sidebarEl.classList.remove('open');
      overlay.classList.remove('open');
    });

    // Logout action
    document.getElementById('logout-btn')?.addEventListener('click', async () => {
      try {
        await CampusAPI.post('/auth/logout', {}, { skipAuthRedirect: true });
      } catch (_) {
        // Proceed with client logout regardless
      }
      CampusAPI.clearSession();
      window.location.href = '/login.html';
    });

    refreshUnreadBadge();
  }

  async function refreshUnreadBadge() {
    if (!CampusAPI.getToken()) return;
    try {
      const res = await CampusAPI.get('/notifications?unread=true&limit=1', { skipAuthRedirect: true });
      const count = res.unread_count || 0;
      ['sidebar-notif-badge', 'topbar-notif-badge'].forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (count > 0) {
          el.textContent = count > 99 ? '99+' : String(count);
          el.classList.remove('hidden');
        } else {
          el.classList.add('hidden');
        }
      });
    } catch (_) {
      // Non-critical
    }
  }

  async function populateSelectMeta(categorySelectId, locationSelectId, includeAll = false) {
    const [catRes, locRes] = await Promise.all([
      CampusAPI.get('/categories', { skipAuthRedirect: true }),
      CampusAPI.get('/locations', { skipAuthRedirect: true }),
    ]);

    if (categorySelectId) {
      const sel = document.getElementById(categorySelectId);
      if (sel) {
        const first = includeAll ? '<option value="">All Categories</option>' : '<option value="">Select category...</option>';
        sel.innerHTML = first + catRes.data.map((c) => `<option value="${c.id}">${CampusUI.escapeHtml(c.name)}</option>`).join('');
      }
    }

    if (locationSelectId) {
      const sel = document.getElementById(locationSelectId);
      if (sel) {
        const first = includeAll ? '<option value="">All Locations</option>' : '<option value="">Select campus location...</option>';
        sel.innerHTML = first + locRes.data.map((l) => `<option value="${l.id}">${CampusUI.escapeHtml(l.name)}</option>`).join('');
      }
    }

    return { categories: catRes.data, locations: locRes.data };
  }

  window.CampusAuth = {
    dashboardUrlForRole,
    requireAuth,
    renderPublicNavbar,
    renderAppShell,
    refreshUnreadBadge,
    populateSelectMeta,
  };
})();
