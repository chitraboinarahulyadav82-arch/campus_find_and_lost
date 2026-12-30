(async function initMyReports() {
  const user = await CampusAuth.requireAuth();
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'My Reports', activeNav: 'my-reports' });

  const container = document.getElementById('my-reports-container');
  const countEl = document.getElementById('reports-count');

  async function loadReports() {
    container.innerHTML = CampusUI.renderLoading();
    try {
      const res = await CampusAPI.get('/items?mine=true&type=all&limit=100');
      const items = res.data;
      countEl.textContent = `${items.length} report(s)`;

      if (!items.length) {
        container.innerHTML = CampusUI.renderEmpty({
          title: 'You have not submitted any reports yet',
          message: 'Report a lost or found belonging to track it from here.',
          actionHtml: '<a href="/report-lost.html" class="btn btn-primary btn-sm">Report Lost Item</a>',
        });
        return;
      }

      container.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Code</th><th>Item</th><th>Type</th><th>Location</th><th>Date</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              ${items
                .map(
                  (item) => `
                <tr>
                  <td><a href="/item-details.html?id=${encodeURIComponent(item.report_code)}" style="color:var(--accent-600);font-weight:700">${CampusUI.escapeHtml(item.report_code)}</a></td>
                  <td><strong>${CampusUI.escapeHtml(item.title)}</strong><div class="text-xs text-muted">${CampusUI.escapeHtml(item.category_name)}</div></td>
                  <td>${CampusUI.typeBadge(item.report_type)}</td>
                  <td>${CampusUI.escapeHtml(item.location_name)}</td>
                  <td>${CampusUI.formatDate(item.event_date)}</td>
                  <td>${CampusUI.statusBadge(item.status)}</td>
                  <td>
                    <div class="flex gap-1">
                      <a href="/item-details.html?id=${encodeURIComponent(item.report_code)}" class="btn btn-outline btn-sm">View</a>
                      ${!['Recovered', 'Closed'].includes(item.status) ? `<button type="button" class="btn btn-outline btn-sm edit-btn" data-code="${CampusUI.escapeHtml(item.report_code)}" data-title="${CampusUI.escapeHtml(item.title)}" data-desc="${CampusUI.escapeHtml(item.short_description)}">Edit</button>` : ''}
                      ${!['Claim Pending', 'Verified', 'Recovered'].includes(item.status) ? `<button type="button" class="btn btn-danger btn-sm del-btn" data-code="${CampusUI.escapeHtml(item.report_code)}">Delete</button>` : ''}
                    </div>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      container.querySelectorAll('.del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm(`Delete report ${btn.dataset.code}?`)) return;
          try {
            await CampusAPI.del(`/items/${encodeURIComponent(btn.dataset.code)}`);
            CampusUI.toast('Report deleted.', 'success');
            loadReports();
          } catch (err) {
            CampusUI.toast(err.message, 'error');
          }
        });
      });

      container.querySelectorAll('.edit-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          CampusUI.openModal({
            title: `Edit Report ${btn.dataset.code}`,
            bodyHtml: `
              <div class="form-group">
                <label class="form-label">Item Name</label>
                <input type="text" id="edit-title" class="form-control" value="${btn.dataset.title}" />
              </div>
              <div class="form-group">
                <label class="form-label">Description</label>
                <textarea id="edit-desc" class="form-control">${btn.dataset.desc}</textarea>
              </div>
            `,
            footerHtml: `
              <button class="btn btn-outline" onclick="CampusUI.closeModal()">Cancel</button>
              <button class="btn btn-primary" id="save-edit-btn">Save Changes</button>
            `,
            onMount: (backdrop) => {
              backdrop.querySelector('#save-edit-btn').addEventListener('click', async () => {
                try {
                  await CampusAPI.put(`/items/${encodeURIComponent(btn.dataset.code)}`, {
                    title: backdrop.querySelector('#edit-title').value.trim(),
                    description: backdrop.querySelector('#edit-desc').value.trim(),
                  });
                  CampusUI.closeModal();
                  CampusUI.toast('Report updated!', 'success');
                  loadReports();
                } catch (err) {
                  CampusUI.toast(err.message, 'error');
                }
              });
            },
          });
        });
      });
    } catch (err) {
      container.innerHTML = CampusUI.renderEmpty({ title: 'Error loading reports', message: err.message, iconName: 'alert' });
    }
  }

  window.addEventListener('campus:items:changed', () => {
    if (!document.querySelector('.modal-backdrop')) loadReports();
  });
  loadReports();
})();
