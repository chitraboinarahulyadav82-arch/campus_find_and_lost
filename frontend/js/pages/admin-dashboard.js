(async function initAdminDashboard() {
  const user = await CampusAuth.requireAuth({ allowedRoles: ['admin'] });
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'Admin Dashboard', activeNav: 'admin-dashboard' });

  const csvBtn = document.getElementById('export-csv-btn');
  csvBtn.addEventListener('click', async () => {
    csvBtn.disabled = true;
    try {
      const response = await fetch('/api/admin/export/reports.csv', {
        headers: { Authorization: 'Bearer ' + CampusAPI.getToken() }
      });
      if (!response.ok) throw new Error('CSV export failed (' + response.status + ').');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url; link.download = 'campusfind-reports.csv'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { CampusUI.toast(err.message, 'error'); }
    finally { csvBtn.disabled = false; }
  });

  let loading = false;
  let refreshQueued = false;
  async function loadDashboard() {
    if (loading) { refreshQueued = true; return; }
    loading = true;
    try {
      const scope = document.getElementById('activity-scope').value;
      const filter = scope === 'all' ? '' : ['admin', 'user'].includes(scope) ? 'scope=' + scope : 'entityType=' + scope;
      const [dashRes, statsRes, recentRes, activityRes, catRes, locRes] = await Promise.all([
        CampusAPI.get('/admin/dashboard'),
        CampusAPI.get('/dashboard/stats'),
        CampusAPI.get('/dashboard/recent-items'),
        CampusAPI.get('/dashboard/recent-activity?' + filter),
        CampusAPI.get('/categories'),
        CampusAPI.get('/locations'),
      ]);

      const { charts, health } = dashRes.data;
      const summary = statsRes.data;
      const recent_activity = activityRes.data;
      document.getElementById('dashboard-message').textContent = '';

      // Health chips
      const sq = document.getElementById('sqlite-health');
      sq.innerHTML = `<span class="health-dot ${health.sqlite.connected ? 'up' : 'down'}"></span> SQLite: ${health.sqlite.connected ? 'Connected' : 'Disconnected'}`;
      const mg = document.getElementById('mongo-health');
      mg.innerHTML = `<span class="health-dot ${health.mongodb.connected ? 'up' : 'down'}"></span> MongoDB: ${health.mongodb.connected ? 'Connected' : 'Disconnected'}`;
      document.getElementById('sync-time').textContent = 'Last sync: ' + new Date(health.synchronized_at).toLocaleString();

      // KPIs
      document.getElementById('admin-kpis').innerHTML = `
        <div class="kpi-card"><div><div class="kpi-label">Activity Logs</div>
          <div class="kpi-value">${summary.total_activity_logs}</div></div>
          <div class="kpi-icon navy">${CampusUI.icon('activity', 22)}</div></div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Registered Users</div>
            <div class="kpi-value">${summary.total_users}</div>
            <div class="kpi-sub">${summary.students} students • ${summary.staff} staff</div>
          </div>
          <div class="kpi-icon navy">${CampusUI.icon('users', 22)}</div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Total Lost Items</div>
            <div class="kpi-value">${summary.lost_items}</div>
            <div class="kpi-sub">Active &amp; historical</div>
          </div>
          <div class="kpi-icon red">${CampusUI.icon('alert', 22)}</div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Total Found Items</div>
            <div class="kpi-value">${summary.found_items}</div>
            <div class="kpi-sub">${summary.total_items} combined reports</div>
          </div>
          <div class="kpi-icon blue">${CampusUI.icon('box', 22)}</div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Recovered Items</div>
            <div class="kpi-value">${summary.recovered_items}</div>
            <div class="kpi-sub">${summary.recovery_rate}% recovery rate</div>
          </div>
          <div class="kpi-icon green">${CampusUI.icon('checkCircle', 22)}</div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Pending Claims</div>
            <div class="kpi-value">${summary.pending_claims + summary.under_review_claims}</div>
            <div class="kpi-sub">${summary.approved_claims} approved total</div>
          </div>
          <div class="kpi-icon amber">${CampusUI.icon('fileText', 22)}</div>
        </div>
      `;

      // Render Canvas Charts
      CampusCharts.drawGroupedMonthlyChart(document.getElementById('chart-monthly'), charts.monthly || []);
      const statusNames = ['Lost', 'Found', 'Claim Pending', 'Verified', 'Recovered', 'Closed'];
      CampusCharts.drawDoughnutChart(
        document.getElementById('chart-status'),
        statusNames.map(s => s === 'Claim Pending' ? 'Pending' : s),
        statusNames.map(s => (charts.by_status || []).find(row => row.status === s)?.count || 0)
      );
      CampusCharts.drawBarChart(
        document.getElementById('chart-category'),
        (charts.by_category || []).map((c) => c.name),
        (charts.by_category || []).map((c) => c.count),
        { color: '#2B8AE2' }
      );

      document.getElementById('admin-recent-items').innerHTML = recentRes.data.length
        ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Item</th><th>Type</th><th>Status</th><th>Reported</th></tr></thead><tbody>${recentRes.data.map(r =>
          `<tr><td><a href="/item-details.html?id=${encodeURIComponent(r.report_code)}">${CampusUI.escapeHtml(r.title)}</a></td>
          <td>${CampusUI.typeBadge(r.report_type)}</td><td>${CampusUI.statusBadge(r.status)}</td><td>${CampusUI.formatDateTime(r.created_at)}</td></tr>`
        ).join('')}</tbody></table></div>`
        : CampusUI.renderEmpty({ title: 'No reports yet', message: 'New reports will appear here.' });
      CampusCharts.drawBarChart(
        document.getElementById('chart-location'),
        (charts.by_location || []).slice(0, 7).map((l) => l.name),
        (charts.by_location || []).slice(0, 7).map((l) => l.count),
        { color: '#0B2545' }
      );

      // Categories manager list
      document.getElementById('categories-list').innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${catRes.data
            .map(
              (c) => `<span class="badge" style="background:var(--surface-alt);border:1px solid var(--border);color:var(--navy-900);padding:6px 10px;">
                ${CampusUI.escapeHtml(c.name)} (${c.item_count || 0})
                <button type="button" class="del-cat-btn" data-id="${c.id}" style="border:none;background:none;color:var(--danger-fg);cursor:pointer;font-weight:700;margin-left:4px;">×</button>
              </span>`
            )
            .join('')}
        </div>`;

      document.querySelectorAll('.del-cat-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Delete this category? (Blocked if linked to existing reports)')) return;
          try {
            await CampusAPI.del(`/admin/categories/${btn.dataset.id}`);
            CampusUI.toast('Category deleted.', 'success');
            loadDashboard();
          } catch (err) {
            CampusUI.toast(err.message, 'error');
          }
        });
      });

      // Locations manager list
      document.getElementById('locations-list').innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${locRes.data
            .map(
              (l) => `<span class="badge" style="background:var(--surface-alt);border:1px solid var(--border);color:var(--navy-900);padding:6px 10px;">
                ${CampusUI.escapeHtml(l.name)} (${l.item_count || 0})
                <button type="button" class="del-loc-btn" data-id="${l.id}" style="border:none;background:none;color:var(--danger-fg);cursor:pointer;font-weight:700;margin-left:4px;">×</button>
              </span>`
            )
            .join('')}
        </div>`;

      document.querySelectorAll('.del-loc-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Delete this campus location?')) return;
          try {
            await CampusAPI.del(`/admin/locations/${btn.dataset.id}`);
            CampusUI.toast('Location deleted.', 'success');
            loadDashboard();
          } catch (err) {
            CampusUI.toast(err.message, 'error');
          }
        });
      });

      // Recent activity
      const actBox = document.getElementById('admin-activity-box');
      actBox.innerHTML = recent_activity.length
        ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Description</th></tr></thead><tbody>${recent_activity
            .map(
              (a) => `<tr>
                <td class="text-xs">${CampusUI.formatDateTime(a.createdAt)}</td>
                <td><strong>${CampusUI.escapeHtml(a.actorName)}</strong><div class="text-xs text-muted">${CampusUI.escapeHtml(a.actorRole)}</div></td>
                <td><span class="badge badge-found">${CampusUI.escapeHtml(a.action)}</span></td>
                <td class="text-sm">${CampusUI.escapeHtml(a.description)}</td>
              </tr>`
            )
            .join('')}</tbody></table></div>`
        : CampusUI.renderEmpty({ title: 'No activity logs recorded yet', message: health.mongodb.connected ? 'Actions will appear here.' : 'Connect MongoDB to store activity audit logs.', iconName: 'activity' });
    } catch (err) {
      document.getElementById('dashboard-message').textContent = 'Unable to refresh dashboard: ' + err.message + '. Retrying automatically.';
      document.getElementById('mongo-health').textContent = 'MongoDB: Status unavailable';
      document.getElementById('sqlite-health').textContent = 'SQLite: Status unavailable';
      try {
        const health = await (await fetch('/api/health', { cache: 'no-store' })).json();
        for (const [id, label, state] of [['mongo-health', 'MongoDB', health.databases.mongodb],
          ['sqlite-health', 'SQLite', health.databases.sqlite]]) {
          document.getElementById(id).innerHTML = `<span class="health-dot ${state.connected ? 'up' : 'down'}"></span> ${label}: ${state.connected ? 'Connected' : 'Disconnected'}`;
        }
      } catch (_) { /* The server itself may be unreachable. */ }
    } finally {
      loading = false;
      if (refreshQueued) { refreshQueued = false; loadDashboard(); }
    }
  }

  document.getElementById('add-category-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('new-cat-name');
    try {
      await CampusAPI.post('/admin/categories', { name: input.value.trim() });
      input.value = '';
      CampusUI.toast('Category added!', 'success');
      loadDashboard();
    } catch (err) {
      CampusUI.toast(err.message, 'error');
    }
  });

  document.getElementById('add-location-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameEl = document.getElementById('new-loc-name');
    const bldEl = document.getElementById('new-loc-building');
    try {
      await CampusAPI.post('/admin/locations', {
        name: nameEl.value.trim(),
        building: bldEl.value.trim(),
      });
      nameEl.value = '';
      bldEl.value = '';
      CampusUI.toast('Campus location added!', 'success');
      loadDashboard();
    } catch (err) {
      CampusUI.toast(err.message, 'error');
    }
  });

  document.getElementById('activity-scope').addEventListener('change', loadDashboard);
  window.addEventListener('campus:activity:changed', loadDashboard);
  window.addEventListener('campus:items:changed', loadDashboard);
  // Poll as a fallback if the socket is disconnected or an event was missed.
  setInterval(() => { if (!document.hidden) loadDashboard(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadDashboard(); });
  loadDashboard();
})();
