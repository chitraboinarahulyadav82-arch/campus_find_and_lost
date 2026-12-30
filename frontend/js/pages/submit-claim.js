(async function initSubmitClaim() {
  const user = await CampusAuth.requireAuth();
  if (!user) return;

  CampusAuth.renderAppShell({
    user,
    pageTitle: 'Submit Ownership Claim',
    activeNav: 'my-claims',
  });

  const selectEl = document.getElementById('report_id');
  const previewEl = document.getElementById('selected-item-preview');
  const qBox = document.getElementById('verification-question-box');
  const qText = document.getElementById('verification-question-text');
  const proofDrop = document.getElementById('proof-dropzone');
  const proofInput = document.getElementById('proof');
  const proofLabel = document.getElementById('proof-label');

  proofDrop.addEventListener('click', () => proofInput.click());
  proofInput.addEventListener('change', () => {
    const f = proofInput.files[0];
    if (f) {
      proofLabel.innerHTML = `<strong>${CampusUI.escapeHtml(f.name)}</strong> (${(f.size / 1024).toFixed(1)} KB)`;
    }
  });

  async function loadSelectedItemDetails(reportCode) {
    if (!reportCode) {
      qBox.classList.add('hidden');
      previewEl.innerHTML = `<div class="card-header"><h3>Selected Item Summary</h3></div><div class="card-body"><p class="text-sm text-muted">Select an item to preview details.</p></div>`;
      return;
    }
    try {
      const res = await CampusAPI.get(`/items/${encodeURIComponent(reportCode)}`);
      const item = res.data;
      if (item.verification_question) {
        qText.textContent = item.verification_question;
        qBox.classList.remove('hidden');
      } else {
        qBox.classList.add('hidden');
      }
      previewEl.innerHTML = `
        <div class="card-header"><h3>Selected Item Summary</h3>${CampusUI.statusBadge(item.status)}</div>
        <div class="card-body">
          <div class="detail-image-box mb-2">
            <img src="${CampusUI.escapeHtml(item.primary_image_url || CampusUI.itemPlaceholderImage('found'))}" alt="" />
          </div>
          <div class="item-code">${CampusUI.escapeHtml(item.report_code)}</div>
          <h3 style="margin:4px 0 8px;">${CampusUI.escapeHtml(item.title)}</h3>
          <p class="text-sm text-muted mb-2">${CampusUI.escapeHtml(item.short_description)}</p>
          <div class="text-sm" style="display:grid;gap:6px;">
            <div><strong>Category:</strong> ${CampusUI.escapeHtml(item.category_name)}</div>
            <div><strong>Location:</strong> ${CampusUI.escapeHtml(item.location_name)}</div>
            <div><strong>Date Found:</strong> ${CampusUI.formatDate(item.event_date)}</div>
          </div>
        </div>
      `;
    } catch (err) {
      CampusUI.toast(err.message, 'error');
    }
  }

  try {
    const res = await CampusAPI.get('/items?type=found&limit=100');
    const claimable = res.data.filter(
      (i) => !['Recovered', 'Closed'].includes(i.status) && Number(i.reporter_id) !== Number(user.id)
    );

    if (!claimable.length) {
      selectEl.innerHTML = '<option value="">No claimable found items available</option>';
    } else {
      selectEl.innerHTML =
        '<option value="">Choose a found item...</option>' +
        claimable
          .map((i) => `<option value="${CampusUI.escapeHtml(i.report_code)}">${CampusUI.escapeHtml(i.report_code)} — ${CampusUI.escapeHtml(i.title)} (${CampusUI.escapeHtml(i.location_name)})</option>`)
          .join('');
    }

    const preselected = CampusUI.getParam('item');
    if (preselected) {
      selectEl.value = preselected;
      loadSelectedItemDetails(preselected);
    }
  } catch (err) {
    CampusUI.toast(err.message, 'error');
  }

  selectEl.addEventListener('change', () => loadSelectedItemDetails(selectEl.value));

  document.getElementById('claim-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertBox = document.getElementById('claim-alert');
    const submitBtn = document.getElementById('claim-submit-btn');
    alertBox.className = 'hidden';

    const fd = new FormData();
    fd.append('report_id', selectEl.value);
    fd.append('ownership_explanation', document.getElementById('ownership_explanation').value.trim());
    fd.append('identifying_details', document.getElementById('identifying_details').value.trim());
    fd.append('verification_answer', document.getElementById('verification_answer').value.trim());
    if (proofInput.files[0]) fd.append('proof', proofInput.files[0]);

    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting Claim...';
    try {
      const res = await CampusAPI.upload('/claims', fd, 'POST');
      CampusUI.toast(`Claim ${res.data.claim_code} submitted!`, 'success');
      window.location.href = '/my-claims.html';
    } catch (err) {
      alertBox.className = 'alert alert-danger';
      alertBox.textContent = err.message;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Ownership Claim';
    }
  });
})();
