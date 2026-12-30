(async function initActivityLogs() {
  const user = await CampusAuth.requireAuth({ allowedRoles: ['admin'] });
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'Activity Logs', activeNav: 'activity-logs' });

  const box = document.getElementById('activity-table-box');
  const searchEl = document.getElementById('log-search');
  const entityEl = document.getElementById('log-entity');
  const severityEl = document.getElementById('log-severity');
  const terminal = document.getElementById('server-log-terminal');

  async function loadActivity() {
    box.innerHTML = CampusUI.renderLoading();
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (searchEl.value.trim()) qs.set('search', searchEl.value.trim());
      if (entityEl.value !== 'all') qs.set('entityType', entityEl.value);
      if (severityEl.value !== 'all') qs.set('severity', severityEl.value);

      const res = await CampusAPI.get(`/admin/activity?${qs.toString()}`);
      if (!res.mongo_connected) {
        box.innerHTML = CampusUI.renderEmpty({
          title: 'MongoDB is currently disconnected',
          message: 'Connect MongoDB (MONGODB_URI in .env) to query persistent activity_logs documents.',
          iconName: 'activity',
        });
        return;
      }

      if (!res.data.length) {
        box.innerHTML = CampusUI.renderEmpty({ title: 'No activity entries match your filter', message: 'Try broadening your search.', iconName: 'activity' });
        return;
      }

      box.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Level</th><th>Description</th></tr></thead>
            <tbody>
              ${res.data
                .map(
                  (l) => `
                <tr>
                  <td class="text-xs" style="white-space:nowrap">${CampusUI.formatDateTime(l.createdAt)}</td>
                  <td><strong>${CampusUI.escapeHtml(l.actorName)}</strong><div class="text-xs text-muted">${CampusUI.escapeHtml(l.actorRole)}</div></td>
                  <td><code style="font-size:0.78rem;color:var(--navy-900);font-weight:700">${CampusUI.escapeHtml(l.action)}</code></td>
                  <td class="text-xs">${CampusUI.escapeHtml(l.entityType)} ${l.entityId ? `• ${CampusUI.escapeHtml(l.entityId)}` : ''}</td>
                  <td><span class="badge ${l.severity === 'error' ? 'badge-rejected' : l.severity === 'warning' ? 'badge-pending' : 'badge-found'}">${CampusUI.escapeHtml(l.severity)}</span></td>
                  <td class="text-sm">${CampusUI.escapeHtml(l.description)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      box.innerHTML = CampusUI.renderEmpty({ title: 'Error loading activity logs', message: err.message, iconName: 'alert' });
    }
  }

  async function loadServerLog(type) {
    terminal.textContent = `Streaming logs/${type}.log...`;
    try {
      const res = await CampusAPI.get(`/admin/logs?type=${type}&lines=120`);
      terminal.textContent = res.data.lines.length
        ? res.data.lines.join('\n')
        : `(logs/${type}.log is currently empty)`;
    } catch (err) {
      terminal.textContent = `Error reading log stream: ${err.message}`;
    }
  }

  document.querySelectorAll('.log-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => loadServerLog(btn.dataset.type));
  });

  let t;
  searchEl.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(loadActivity, 300);
  });
  entityEl.addEventListener('change', loadActivity);
  severityEl.addEventListener('change', loadActivity);

  window.addEventListener('campus:activity:changed', loadActivity);
  loadActivity();
  loadServerLog('access');
})();
