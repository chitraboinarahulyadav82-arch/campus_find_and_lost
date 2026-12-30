(async function initItemDetails() {
  CampusAuth.renderPublicNavbar('browse');
  const id = CampusUI.getParam('id');
  const container = document.getElementById('item-detail-container');

  if (!id) {
    container.innerHTML = CampusUI.renderEmpty({
      title: 'Missing item reference',
      message: 'Please open an item from Browse Items or your Dashboard.',
      actionHtml: '<a href="/browse.html" class="btn btn-primary btn-sm">Browse Items</a>',
    });
    return;
  }

  container.innerHTML = CampusUI.renderLoading('Loading item details & recovery timeline...');

  async function loadItem() {
    try {
      const res = await CampusAPI.get(`/items/${encodeURIComponent(id)}`, { skipAuthRedirect: true });
      const item = res.data;
      const user = CampusAPI.getCachedUser();
      const isStaffOrAdmin = user && ['staff', 'admin'].includes(user.role);
      const isJustCreated = CampusUI.getParam('new') === '1';

      const imgUrl = item.primary_image_url || CampusUI.itemPlaceholderImage(item.report_type);

      const matchesHtml = item.possible_matches?.length
        ? `<div style="display:grid;gap:10px;">
            ${item.possible_matches
              .map(
                (m) => `
              <a href="/item-details.html?id=${encodeURIComponent(m.report_code)}" class="match-item">
                <img src="${CampusUI.escapeHtml(m.primary_image_url || CampusUI.itemPlaceholderImage(m.report_type))}" alt="" />
                <div style="min-width:0">
                  <strong style="display:block;font-size:0.88rem;color:var(--navy-900)">${CampusUI.escapeHtml(m.title)}</strong>
                  <span class="text-xs text-muted">${CampusUI.escapeHtml(m.location_name)} • ${CampusUI.formatDate(m.event_date)}</span>
                  <div class="text-xs text-muted">${CampusUI.escapeHtml(m.match_reasons.join(' · '))}</div>
                </div>
                <span class="match-score">${m.match_score}%</span>
              </a>`
              )
              .join('')}
          </div>`
        : `<p class="text-sm text-muted">No opposite-type matches detected yet.</p>`;

      container.innerHTML = `
        ${isJustCreated ? `<div class="alert alert-success">✓ Report <strong>${CampusUI.escapeHtml(item.report_code)}</strong> has been saved to MongoDB. Check possible matches below.</div>` : ''}
        <div class="grid-main-side">
          <div style="display:grid;gap:20px;">
            <div class="card">
              <div class="card-body">
                <div class="detail-image-box mb-2">
                  <img src="${CampusUI.escapeHtml(imgUrl)}" alt="${CampusUI.escapeHtml(item.title)}" />
                </div>
                <div class="flex items-center justify-between flex-wrap gap-1 mb-1">
                  <div class="flex gap-1 items-center">
                    ${CampusUI.typeBadge(item.report_type)}
                    ${CampusUI.statusBadge(item.status)}
                    <span class="badge" style="background:var(--surface-alt);border:1px solid var(--border);color:var(--navy-900)">${CampusUI.escapeHtml(item.report_code)}</span>
                  </div>
                  <span class="text-xs text-muted">Reported ${CampusUI.formatDateTime(item.created_at)}</span>
                </div>
                <h1 style="font-size:1.65rem;margin:10px 0 8px;">${CampusUI.escapeHtml(item.title)}</h1>
                <p style="color:var(--text-700);margin-bottom:20px;">${CampusUI.escapeHtml(item.description)}</p>

                <div class="spec-grid">
                  <div class="spec-item"><span>Category</span><strong>${CampusUI.escapeHtml(item.category_name)}</strong></div>
                  <div class="spec-item"><span>Campus Location</span><strong>${CampusUI.escapeHtml(item.location_name)}</strong></div>
                  <div class="spec-item"><span>Specific Spot</span><strong>${CampusUI.escapeHtml(item.specific_spot || 'Not specified')}</strong></div>
                  <div class="spec-item"><span>Event Date</span><strong>${CampusUI.formatDate(item.event_date)}</strong></div>
                  <div class="spec-item"><span>Brand / Model</span><strong>${CampusUI.escapeHtml(item.brand || '—')}</strong></div>
                  <div class="spec-item"><span>Color</span><strong>${CampusUI.escapeHtml(item.color || '—')}</strong></div>
                  <div class="spec-item"><span>Reported By</span><strong>${CampusUI.escapeHtml(item.reporter_name)}</strong></div>
                  <div class="spec-item"><span>Contact Info</span><strong>${CampusUI.escapeHtml(item.contact_info)}</strong></div>
                </div>

                ${
                  item.verification_expected_answer || item.hidden_identifying_marks
                    ? `<div class="alert alert-info mt-2" style="flex-direction:column;">
                        <strong>🔒 Private Verification Details (Visible to Owner / Staff / Admin Only)</strong>
                        ${item.verification_question ? `<div><strong>Question:</strong> ${CampusUI.escapeHtml(item.verification_question)}</div>` : ''}
                        ${item.verification_expected_answer ? `<div><strong>Expected Answer:</strong> ${CampusUI.escapeHtml(item.verification_expected_answer)}</div>` : ''}
                        ${item.hidden_identifying_marks ? `<div><strong>Hidden Marks:</strong> ${CampusUI.escapeHtml(item.hidden_identifying_marks)}</div>` : ''}
                      </div>`
                    : item.has_verification_question
                    ? `<div class="alert alert-info mt-2">🛡️ This found item includes a <strong>verification question</strong> to protect ownership. Answer it when submitting your claim.</div>`
                    : ''
                }

                <div class="flex gap-1 flex-wrap mt-3">
                  ${
                    item.can_claim
                      ? `<a href="/submit-claim.html?item=${encodeURIComponent(item.report_code)}" class="btn btn-accent btn-lg">Submit Ownership Claim</a>`
                      : ''
                  }
                  ${
                    item.can_edit && isStaffOrAdmin
                      ? `<button type="button" id="update-status-btn" class="btn btn-primary">Update Recovery Status</button>`
                      : ''
                  }
                  ${
                    item.can_edit
                      ? `<button type="button" id="delete-item-btn" class="btn btn-danger">Remove Report</button>`
                      : ''
                  }
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <h3>Possible Item Match Suggestions</h3>
                <span class="badge badge-approved">${item.possible_matches?.length || 0} Match(es)</span>
              </div>
              <div class="card-body">${matchesHtml}</div>
            </div>
          </div>

          <div style="display:grid;gap:20px;">
            <div class="card">
              <div class="card-header">
                <h3>Item Recovery Timeline</h3>
                <span class="text-xs text-muted">${item.timeline?.length || 0} event(s)</span>
              </div>
              <div class="card-body">
                ${CampusUI.renderTimeline(item.timeline || [])}
              </div>
            </div>

            <div class="card">
              <div class="card-header"><h3>Collection Desk Info</h3></div>
              <div class="card-body text-sm" style="color:var(--text-700);display:grid;gap:8px;">
                <div><strong>Handover Point:</strong> ${CampusUI.escapeHtml(item.handover_location)}</div>
                <div><strong>Total Claims Filed:</strong> ${item.claim_count || 0}</div>
                ${item.recovery_notes ? `<div><strong>Recovery Note:</strong> ${CampusUI.escapeHtml(item.recovery_notes)}</div>` : ''}
                ${item.mongo_item_id ? `<div class="text-xs text-muted">MongoDB Ref: <code>${CampusUI.escapeHtml(item.mongo_item_id)}</code></div>` : ''}
              </div>
            </div>
          </div>
        </div>
      `;

      document.getElementById('update-status-btn')?.addEventListener('click', () => {
        const statuses = ['Lost', 'Found', 'Claim Pending', 'Verified', 'Recovered', 'Closed'];
        CampusUI.openModal({
          title: 'Update Item Recovery Status',
          bodyHtml: `
            <div class="form-group">
              <label class="form-label">New Status</label>
              <select id="modal-status" class="form-control">
                ${statuses.map((s) => `<option value="${s}" ${s === item.status ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Recovery / Timeline Note</label>
              <textarea id="modal-note" class="form-control" placeholder="e.g. Verified student ID and handed over at reception desk."></textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Handover Location</label>
              <input type="text" id="modal-handover" class="form-control" value="${CampusUI.escapeHtml(item.handover_location)}" />
            </div>
          `,
          footerHtml: `
            <button type="button" class="btn btn-outline" onclick="CampusUI.closeModal()">Cancel</button>
            <button type="button" class="btn btn-primary" id="modal-save-status">Save Status</button>
          `,
          onMount: (backdrop) => {
            backdrop.querySelector('#modal-save-status').addEventListener('click', async () => {
              try {
                await CampusAPI.put(`/items/${encodeURIComponent(item.report_code)}`, {
                  status: backdrop.querySelector('#modal-status').value,
                  recovery_notes: backdrop.querySelector('#modal-note').value.trim(),
                  handover_location: backdrop.querySelector('#modal-handover').value.trim(),
                });
                CampusUI.closeModal();
                CampusUI.toast('Item status & timeline updated!', 'success');
                loadItem();
              } catch (err) {
                CampusUI.toast(err.message, 'error');
              }
            });
          },
        });
      });

      document.getElementById('delete-item-btn')?.addEventListener('click', async () => {
        if (!confirm(`Are you sure you want to remove report ${item.report_code}?`)) return;
        try {
          await CampusAPI.del(`/items/${encodeURIComponent(item.report_code)}`);
          CampusUI.toast('Report removed.', 'success');
          window.location.href = isStaffOrAdmin ? '/manage-items.html' : '/my-reports.html';
        } catch (err) {
          CampusUI.toast(err.message, 'error');
        }
      });
    } catch (err) {
      container.innerHTML = CampusUI.renderEmpty({
        title: 'Item not found',
        message: err.message,
        iconName: 'alert',
        actionHtml: '<a href="/browse.html" class="btn btn-primary btn-sm">Back to Browse</a>',
      });
    }
  }

  loadItem();
})();
