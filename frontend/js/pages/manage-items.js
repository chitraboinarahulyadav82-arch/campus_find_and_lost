(async function initManageItems() {
  const user = await CampusAuth.requireAuth({ allowedRoles: ['staff', 'admin'] });
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'Manage Items', activeNav: 'manage-items' });

  const box = document.getElementById('items-table-box');
  const searchEl = document.getElementById('item-search');
  const typeEl = document.getElementById('item-type-filter');
  const statusEl = document.getElementById('item-status-filter');

  document.getElementById('download-csv-btn').addEventListener('click', () => {
    window.open(`/api/admin/export/reports.csv?token=${encodeURIComponent(CampusAPI.getToken())}`, '_blank');
  });

  async function loadItems() {
    box.innerHTML = CampusUI.renderLoading();
    try {
      const qs = new URLSearchParams({ limit: '100', sort: 'newest' });
      if (searchEl.value.trim()) qs.set('search', searchEl.value.trim());
      if (typeEl.value) qs.set('type', typeEl.value);
      if (statusEl.value) qs.set('status', statusEl.value);

      const res = await CampusAPI.get(`/items?${qs.toString()}`);
      const items = res.data;

      if (!items.length) {
        box.innerHTML = CampusUI.renderEmpty({ title: 'No items match this filter', message: 'Adjust filters to view more reports.' });
        return;
      }

      const statuses = ['Lost', 'Found', 'Claim Pending', 'Verified', 'Recovered', 'Closed'];
      box.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Code</th><th>Item</th><th>Type</th><th>Location</th><th>Reporter</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${items
                .map(
                  (i) => `
                <tr>
                  <td><a href="/item-details.html?id=${encodeURIComponent(i.report_code)}" style="color:var(--accent-600);font-weight:700">${CampusUI.escapeHtml(i.report_code)}</a></td>
                  <td><strong>${CampusUI.escapeHtml(i.title)}</strong><div class="text-xs text-muted">${CampusUI.escapeHtml(i.category_name)} • ${CampusUI.formatDate(i.event_date)}</div></td>
                  <td>${CampusUI.typeBadge(i.report_type)}</td>
                  <td>${CampusUI.escapeHtml(i.location_name)}</td>
                  <td class="text-sm">${CampusUI.escapeHtml(i.reporter_name)}</td>
                  <td>
                    <select class="form-control status-select" data-code="${CampusUI.escapeHtml(i.report_code)}" style="padding:5px 8px;font-size:0.8rem;min-width:130px;">
                      ${statuses.map((s) => `<option value="${s}" ${s === i.status ? 'selected' : ''}>${s}</option>`).join('')}
                    </select>
                  </td>
                  <td>
                    <div class="flex gap-1">
                      <a href="/item-details.html?id=${encodeURIComponent(i.report_code)}" class="btn btn-outline btn-sm">View</a>
                      <button type="button" class="btn btn-danger btn-sm del-btn" data-code="${CampusUI.escapeHtml(i.report_code)}">Remove</button>
                    </div>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      box.querySelectorAll('.status-select').forEach((sel) => {
        sel.addEventListener('change', async () => {
          try {
            await CampusAPI.put(`/items/${encodeURIComponent(sel.dataset.code)}`, { status: sel.value });
            CampusUI.toast(`${sel.dataset.code} updated to ${sel.value}.`, 'success');
          } catch (err) {
            CampusUI.toast(err.message, 'error');
            loadItems();
          }
        });
      });

      box.querySelectorAll('.del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm(`Remove report ${btn.dataset.code}?`)) return;
          try {
            await CampusAPI.del(`/items/${encodeURIComponent(btn.dataset.code)}`);
            CampusUI.toast('Report removed.', 'success');
            loadItems();
          } catch (err) {
            CampusUI.toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      box.innerHTML = CampusUI.renderEmpty({ title: 'Error', message: err.message, iconName: 'alert' });
    }
  }

  let t;
  searchEl.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(loadItems, 300);
  });
  typeEl.addEventListener('change', loadItems);
  statusEl.addEventListener('change', loadItems);
  window.addEventListener('campus:items:changed', () => {
    if (!document.querySelector('.modal-backdrop')) loadItems();
  });
  loadItems();
})();
