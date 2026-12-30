(async function initStaffDashboard() {
  const user = await CampusAuth.requireAuth({ allowedRoles: ['staff', 'admin'] });
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'Staff Dashboard', activeNav: 'staff-dashboard' });

  const kpiEl = document.getElementById('staff-kpis');
  const claimsBox = document.getElementById('staff-claims-box');
  const itemsBox = document.getElementById('staff-items-box');
  claimsBox.innerHTML = CampusUI.renderLoading();
  itemsBox.innerHTML = CampusUI.renderLoading();

  try {
    const res = await CampusAPI.get('/admin/dashboard');
    const { summary, recent_claims, recent_reports } = res.data;

    kpiEl.innerHTML = `
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Pending Claims</div>
          <div class="kpi-value">${summary.pending_claims}</div>
          <div class="kpi-sub">${summary.under_review_claims} under review</div>
        </div>
        <div class="kpi-icon amber">${CampusUI.icon('fileText', 22)}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Open Found Items</div>
          <div class="kpi-value">${summary.found_items}</div>
          <div class="kpi-sub">${summary.lost_items} lost reports</div>
        </div>
        <div class="kpi-icon blue">${CampusUI.icon('box', 22)}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Verified Items</div>
          <div class="kpi-value">${summary.verified_items}</div>
          <div class="kpi-sub">Ready for handover</div>
        </div>
        <div class="kpi-icon indigo">${CampusUI.icon('shield', 22)}</div>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-label">Recovered Items</div>
          <div class="kpi-value">${summary.recovered_items}</div>
          <div class="kpi-sub">${summary.recovery_rate}% recovery rate</div>
        </div>
        <div class="kpi-icon green">${CampusUI.icon('checkCircle', 22)}</div>
      </div>
    `;

    claimsBox.innerHTML = recent_claims.length
      ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Claim</th><th>Item</th><th>Claimant</th><th>Status</th></tr></thead><tbody>${recent_claims
          .map(
            (c) => `<tr><td><strong>${CampusUI.escapeHtml(c.claim_code)}</strong></td><td>${CampusUI.escapeHtml(c.item_title)}</td><td>${CampusUI.escapeHtml(c.claimant_name)}</td><td>${CampusUI.statusBadge(c.status)}</td></tr>`
          )
          .join('')}</tbody></table></div>`
      : CampusUI.renderEmpty({ title: 'No claims submitted yet', message: 'Claims requiring verification will show up here.' });

    itemsBox.innerHTML = recent_reports.length
      ? `<div style="display:grid;gap:10px;">${recent_reports
          .map(
            (r) => `
          <a href="/item-details.html?id=${encodeURIComponent(r.report_code)}" class="match-item">
            <img src="${CampusUI.escapeHtml(r.primary_image_url || CampusUI.itemPlaceholderImage(r.report_type))}" alt="" />
            <div style="min-width:0">
              <strong style="display:block;font-size:0.86rem;color:var(--navy-900)">${CampusUI.escapeHtml(r.title)}</strong>
              <span class="text-xs text-muted">${CampusUI.escapeHtml(r.report_code)} • ${CampusUI.escapeHtml(r.location_name)}</span>
            </div>
            ${CampusUI.statusBadge(r.status)}
          </a>`
          )
          .join('')}</div>`
      : CampusUI.renderEmpty({ title: 'No reports yet', message: 'Campus reports will appear here.' });
  } catch (err) {
    CampusUI.toast(err.message, 'error');
  }
})();
