(async function initMyClaims() {
  const user = await CampusAuth.requireAuth();
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'My Claims', activeNav: 'my-claims' });

  const container = document.getElementById('my-claims-container');
  const filterEl = document.getElementById('claim-status-filter');

  async function loadClaims() {
    container.innerHTML = CampusUI.renderLoading();
    try {
      const res = await CampusAPI.get(`/claims?mine=true&status=${encodeURIComponent(filterEl.value)}`);
      const claims = res.data;

      if (!claims.length) {
        container.innerHTML = CampusUI.renderEmpty({
          title: 'No ownership claims found',
          message: 'When you spot your lost belonging, submit an ownership claim to recover it.',
          iconName: 'fileText',
          actionHtml: '<a href="/browse.html" class="btn btn-primary btn-sm">Browse Found Items</a>',
        });
        return;
      }

      container.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Claim Code</th><th>Item</th><th>Status</th><th>Reviewer Notes</th><th>Proof</th><th>Submitted</th></tr></thead>
            <tbody>
              ${claims
                .map(
                  (cl) => `
                <tr>
                  <td><strong>${CampusUI.escapeHtml(cl.claim_code)}</strong></td>
                  <td>
                    <a href="/item-details.html?id=${encodeURIComponent(cl.report_code)}" style="color:var(--accent-600);font-weight:700">${CampusUI.escapeHtml(cl.item_title)}</a>
                    <div class="text-xs text-muted">${CampusUI.escapeHtml(cl.report_code)} • ${CampusUI.escapeHtml(cl.location_name)}</div>
                  </td>
                  <td>${CampusUI.statusBadge(cl.status)}</td>
                  <td class="text-sm">${CampusUI.escapeHtml(cl.reviewer_notes || 'Awaiting staff verification')}</td>
                  <td>
                    ${
                      cl.proof_file_url
                        ? `<a href="${CampusAPI.authorizedFileUrl(cl.proof_file_url)}" target="_blank" class="btn btn-outline btn-sm">View Proof</a>`
                        : '<span class="text-xs text-muted">None</span>'
                    }
                  </td>
                  <td class="text-sm">${CampusUI.formatDateTime(cl.created_at)}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      container.innerHTML = CampusUI.renderEmpty({ title: 'Unable to load claims', message: err.message, iconName: 'alert' });
    }
  }

  filterEl.addEventListener('change', loadClaims);
  window.addEventListener('campus:items:changed', loadClaims);
  loadClaims();
})();
