(async function initManageClaims() {
  const user = await CampusAuth.requireAuth({ allowedRoles: ['staff', 'admin'] });
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'Manage Claims', activeNav: 'manage-claims' });

  const box = document.getElementById('claims-table-box');
  const searchEl = document.getElementById('claim-search');
  const statusEl = document.getElementById('claim-status-filter');

  async function loadClaims() {
    box.innerHTML = CampusUI.renderLoading();
    try {
      const qs = new URLSearchParams();
      if (statusEl.value) qs.set('status', statusEl.value);
      if (searchEl.value.trim()) qs.set('search', searchEl.value.trim());

      const res = await CampusAPI.get(`/claims?${qs.toString()}`);
      const claims = res.data;

      if (!claims.length) {
        box.innerHTML = CampusUI.renderEmpty({ title: 'No claims found', message: 'No ownership claims match this filter.', iconName: 'fileText' });
        return;
      }

      box.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Claim</th><th>Item</th><th>Claimant</th><th>Status</th><th>Proof</th><th>Submitted</th><th>Action</th></tr></thead>
            <tbody>
              ${claims
                .map(
                  (c) => `
                <tr>
                  <td><strong>${CampusUI.escapeHtml(c.claim_code)}</strong></td>
                  <td>
                    <a href="/item-details.html?id=${encodeURIComponent(c.report_code)}" style="color:var(--accent-600);font-weight:700">${CampusUI.escapeHtml(c.item_title)}</a>
                    <div class="text-xs text-muted">${CampusUI.escapeHtml(c.report_code)} • ${CampusUI.escapeHtml(c.location_name)}</div>
                  </td>
                  <td><strong>${CampusUI.escapeHtml(c.claimant_name)}</strong><div class="text-xs text-muted">${CampusUI.escapeHtml(c.claimant_student_id || c.claimant_email)}</div></td>
                  <td>${CampusUI.statusBadge(c.status)}</td>
                  <td>${c.proof_file_url ? `<a href="${CampusAPI.authorizedFileUrl(c.proof_file_url)}" target="_blank" class="btn btn-outline btn-sm">Open</a>` : '<span class="text-xs text-muted">None</span>'}</td>
                  <td class="text-sm">${CampusUI.formatDateTime(c.created_at)}</td>
                  <td><button type="button" class="btn btn-primary btn-sm review-btn" data-id="${CampusUI.escapeHtml(c.claim_code)}">Review</button></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      box.querySelectorAll('.review-btn').forEach((btn) => {
        btn.addEventListener('click', () => openReviewModal(btn.dataset.id));
      });
    } catch (err) {
      box.innerHTML = CampusUI.renderEmpty({ title: 'Error', message: err.message, iconName: 'alert' });
    }
  }

  async function openReviewModal(claimCode) {
    try {
      const res = await CampusAPI.get(`/claims/${encodeURIComponent(claimCode)}`);
      const cl = res.data;

      CampusUI.openModal({
        title: `Verify Claim ${cl.claim_code}`,
        bodyHtml: `
          <div class="spec-grid mb-2">
            <div class="spec-item"><span>Item</span><strong>${CampusUI.escapeHtml(cl.item_title)}</strong></div>
            <div class="spec-item"><span>Claimant</span><strong>${CampusUI.escapeHtml(cl.claimant_name)}</strong></div>
          </div>
          <div class="form-group">
            <label class="form-label">Ownership Explanation</label>
            <div style="padding:10px;border-radius:8px;background:var(--surface-alt);border:1px solid var(--border);font-size:0.88rem;">${CampusUI.escapeHtml(cl.ownership_explanation)}</div>
          </div>
          <div class="form-group">
            <label class="form-label">Identifying Details Provided</label>
            <div style="padding:10px;border-radius:8px;background:var(--surface-alt);border:1px solid var(--border);font-size:0.88rem;">${CampusUI.escapeHtml(cl.identifying_details)}</div>
          </div>
          ${
            cl.verification_question_asked || cl.verification_expected_answer
              ? `<div class="alert alert-info" style="flex-direction:column;">
                  <strong>🔒 Verification Question Comparison</strong>
                  ${cl.verification_question_asked ? `<div><strong>Q:</strong> ${CampusUI.escapeHtml(cl.verification_question_asked)}</div>` : ''}
                  <div><strong>Claimant Answer:</strong> ${CampusUI.escapeHtml(cl.verification_answer_provided || 'Not answered')}</div>
                  <div><strong>Expected Answer:</strong> ${CampusUI.escapeHtml(cl.verification_expected_answer || 'Not set')}</div>
                  ${cl.hidden_identifying_marks ? `<div><strong>Hidden Marks:</strong> ${CampusUI.escapeHtml(cl.hidden_identifying_marks)}</div>` : ''}
                </div>`
              : ''
          }
          ${cl.proof_file_url ? `<div class="mb-2"><a href="${CampusAPI.authorizedFileUrl(cl.proof_file_url)}" target="_blank" class="btn btn-outline btn-sm">📎 View Uploaded Proof File</a></div>` : ''}
          <div class="form-group">
            <label class="form-label">Decision Status</label>
            <select id="rv-status" class="form-control">
              <option value="Pending" ${cl.status === 'Pending' ? 'selected' : ''}>Pending</option>
              <option value="Under Review" ${cl.status === 'Under Review' ? 'selected' : ''}>Under Review</option>
              <option value="Approved" ${cl.status === 'Approved' ? 'selected' : ''}>Approved</option>
              <option value="Rejected" ${cl.status === 'Rejected' ? 'selected' : ''}>Rejected</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Reviewer Notes</label>
            <textarea id="rv-notes" class="form-control" style="min-height:70px;" placeholder="Add verification remarks or handover instructions...">${CampusUI.escapeHtml(cl.reviewer_notes || '')}</textarea>
          </div>
        `,
        footerHtml: `
          <button class="btn btn-outline" onclick="CampusUI.closeModal()">Close</button>
          <button class="btn btn-primary" id="rv-save-btn">Save Decision</button>
        `,
        onMount: (backdrop) => {
          backdrop.querySelector('#rv-save-btn').addEventListener('click', async () => {
            try {
              await CampusAPI.put(`/claims/${encodeURIComponent(cl.claim_code)}/status`, {
                status: backdrop.querySelector('#rv-status').value,
                reviewer_notes: backdrop.querySelector('#rv-notes').value.trim(),
              });
              CampusUI.closeModal();
              CampusUI.toast('Claim status updated & claimant notified!', 'success');
              loadClaims();
            } catch (err) {
              CampusUI.toast(err.message, 'error');
            }
          });
        },
      });
    } catch (err) {
      CampusUI.toast(err.message, 'error');
    }
  }

  let t;
  searchEl.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(loadClaims, 300);
  });
  statusEl.addEventListener('change', loadClaims);
  window.addEventListener('campus:items:changed', () => {
    if (!document.querySelector('.modal-backdrop')) loadClaims();
  });
  loadClaims();
})();
