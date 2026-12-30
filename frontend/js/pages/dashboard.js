(async function initDashboard() {
  const user = await CampusAuth.requireAuth();
  if (!user) return;

  CampusAuth.renderAppShell({
    user,
    pageTitle: 'Student Dashboard',
    activeNav: 'dashboard',
  });

  document.getElementById('welcome-heading').textContent = `Welcome back, ${user.full_name.split(' ')[0]}!`;

  const kpiEl = document.getElementById('dashboard-kpis');
  const reportsBox = document.getElementById('recent-reports-box');
  const claimsBox = document.getElementById('recent-claims-box');
  const latestFoundGrid = document.getElementById('latest-found-grid');

  reportsBox.innerHTML = CampusUI.renderLoading();
  claimsBox.innerHTML = CampusUI.renderLoading();
  latestFoundGrid.innerHTML = CampusUI.renderLoading();

  try {
    const [profileRes, foundRes] = await Promise.all([
      CampusAPI.get('/auth/profile'),
      CampusAPI.get('/items?type=found&limit=4&sort=newest'),
    ]);

    const { stats, recent_reports, recent_claims } = profileRes.data;

    kpiEl.innerHTML = `
      <div class="kpi-card">
        <div>
          <div class="kpi-label">My Total Reports</div>
          <div class="kpi-value">${stats.my_reports}</div>
          <div class="kpi-sub">${stats.my_lost} lost • ${stats.my_found} found</div>
        </div>
        <div class="kpi-icon navy">${CampusUI.icon('box', 22)}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Items Recovered</div>
          <div class="kpi-value">${stats.my_recovered}</div>
          <div class="kpi-sub">Returned to owners</div>
        </div>
        <div class="kpi-icon green">${CampusUI.icon('checkCircle', 22)}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">My Ownership Claims</div>
          <div class="kpi-value">${stats.my_claims}</div>
          <div class="kpi-sub">${stats.pending_claims} pending • ${stats.approved_claims} approved</div>
        </div>
        <div class="kpi-icon blue">${CampusUI.icon('fileText', 22)}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Unread Alerts</div>
          <div class="kpi-value">${stats.unread_notifications}</div>
          <div class="kpi-sub"><a href="/notifications.html" style="color:var(--accent-600);font-weight:600">View notifications →</a></div>
        </div>
        <div class="kpi-icon amber">${CampusUI.icon('bell', 22)}</div>
      </div>
    `;

    if (!recent_reports.length) {
      reportsBox.innerHTML = CampusUI.renderEmpty({
        title: 'No reports yet',
        message: 'Report a lost or found item to track it here.',
        actionHtml: '<a href="/report-lost.html" class="btn btn-primary btn-sm">Report Item</a>',
      });
    } else {
      reportsBox.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Code</th><th>Item</th><th>Type</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              ${recent_reports
                .map(
                  (r) => `
                <tr>
                  <td><a href="/item-details.html?id=${encodeURIComponent(r.report_code)}" style="color:var(--accent-600);font-weight:700">${CampusUI.escapeHtml(r.report_code)}</a></td>
                  <td><strong>${CampusUI.escapeHtml(r.title)}</strong><div class="text-xs text-muted">${CampusUI.escapeHtml(r.location_name)}</div></td>
                  <td>${CampusUI.typeBadge(r.report_type)}</td>
                  <td>${CampusUI.statusBadge(r.status)}</td>
                  <td class="text-sm">${CampusUI.formatDate(r.event_date)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>`;
    }

    if (!recent_claims.length) {
      claimsBox.innerHTML = CampusUI.renderEmpty({
        title: 'No claims submitted',
        message: 'Spotted your lost item? Submit an ownership claim.',
        actionHtml: '<a href="/browse.html" class="btn btn-outline btn-sm">Browse Found Items</a>',
        iconName: 'fileText',
      });
    } else {
      claimsBox.innerHTML = `
        <div style="display:grid;gap:12px;">
          ${recent_claims
            .map(
              (cl) => `
            <div style="padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-alt);">
              <div class="flex justify-between items-center gap-1">
                <strong style="font-size:0.88rem;color:var(--navy-900)">${CampusUI.escapeHtml(cl.claim_code)}</strong>
                ${CampusUI.statusBadge(cl.status)}
              </div>
              <div class="text-sm mt-1">${CampusUI.escapeHtml(cl.item_title)}</div>
              <div class="text-xs text-muted mt-1">${CampusUI.escapeHtml(cl.report_code)} • ${CampusUI.formatDateTime(cl.created_at)}</div>
            </div>`
            )
            .join('')}
        </div>`;
    }

    latestFoundGrid.innerHTML = foundRes.data.length
      ? foundRes.data.map(CampusUI.renderItemCard).join('')
      : CampusUI.renderEmpty({ title: 'No found items currently listed', message: 'Check back soon!' });
  } catch (err) {
    CampusUI.toast(err.message, 'error');
  }
})();
