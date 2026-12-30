(async function initReportForm() {
  const reportType = document.body.dataset.reportType || 'lost';
  const user = await CampusAuth.requireAuth();
  if (!user) return;

  CampusAuth.renderAppShell({
    user,
    pageTitle: reportType === 'lost' ? 'Report Lost Item' : 'Report Found Item',
    activeNav: reportType === 'lost' ? 'report-lost' : 'report-found',
  });

  await CampusAuth.populateSelectMeta('category_id', 'location_id', false);

  // Default date = today & contact info = user email/phone
  const today = new Date().toISOString().slice(0, 10);
  document.getElementById('event_date').value = today;
  document.getElementById('contact_info').value = user.phone
    ? `${user.email} | ${user.phone}`
    : user.email;

  // Dropzone image preview
  const dropzone = document.getElementById('photo-dropzone');
  const photoInput = document.getElementById('photo');
  const previewImg = document.getElementById('photo-preview');
  const dropLabel = document.getElementById('dropzone-label');

  function showPreview(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      CampusUI.toast('Selected file exceeds 5 MB limit.', 'error');
      photoInput.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      previewImg.src = ev.target.result;
      previewImg.classList.remove('hidden');
      dropLabel.innerHTML = `<strong>${CampusUI.escapeHtml(file.name)}</strong> (${(file.size / 1024).toFixed(1)} KB)`;
    };
    reader.readAsDataURL(file);
  }

  dropzone.addEventListener('click', () => photoInput.click());
  photoInput.addEventListener('change', () => showPreview(photoInput.files[0]));
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files[0]) {
      photoInput.files = e.dataTransfer.files;
      showPreview(e.dataTransfer.files[0]);
    }
  });

  // Live Match Suggestions & Duplicate Check
  const matchesPanel = document.getElementById('matches-panel');
  const duplicatesPanel = document.getElementById('duplicates-panel');

  async function runMatchCheck() {
    const title = document.getElementById('title').value.trim();
    const category_id = document.getElementById('category_id').value;
    const location_id = document.getElementById('location_id').value;
    if (title.length < 3 && !category_id) {
      CampusUI.toast('Enter at least an item name or select a category to check matches.', 'info');
      return;
    }

    try {
      const res = await CampusAPI.post('/items/check-matches', {
        report_type: reportType,
        title,
        description: document.getElementById('description').value.trim(),
        category_id: category_id || undefined,
        location_id: location_id || undefined,
        event_date: document.getElementById('event_date').value || undefined,
        brand: document.getElementById('brand').value.trim(),
        color: document.getElementById('color').value.trim(),
      });

      const { possible_matches, duplicate_warnings } = res.data;

      if (!possible_matches.length) {
        matchesPanel.innerHTML = `<p class="text-sm text-muted">No strong matches found yet. You'll be notified when a matching report appears.</p>`;
      } else {
        matchesPanel.innerHTML = `<div style="display:grid;gap:10px;">${possible_matches
          .map(
            (m) => `
          <a href="/item-details.html?id=${encodeURIComponent(m.report_code)}" class="match-item" target="_blank">
            <img src="${CampusUI.escapeHtml(m.primary_image_url || CampusUI.itemPlaceholderImage(m.report_type))}" alt="" />
            <div style="min-width:0">
              <strong style="display:block;font-size:0.87rem;color:var(--navy-900);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${CampusUI.escapeHtml(m.title)}</strong>
              <span class="text-xs text-muted">${CampusUI.escapeHtml(m.location_name)} • ${CampusUI.formatDate(m.event_date)}</span>
            </div>
            <span class="match-score">${m.match_score}% Match</span>
          </a>`
          )
          .join('')}</div>`;
      }

      if (!duplicate_warnings.length) {
        duplicatesPanel.innerHTML = `<div class="alert alert-success" style="margin:0;">✓ No duplicate reports detected. Safe to submit!</div>`;
      } else {
        duplicatesPanel.innerHTML = `
          <div class="alert alert-warning" style="margin-bottom:10px;">
            <strong>Possible duplicate(s) found!</strong> Please review before creating a new entry.
          </div>
          <div style="display:grid;gap:8px;">
            ${duplicate_warnings
              .map(
                (d) => `
              <a href="/item-details.html?id=${encodeURIComponent(d.report_code)}" class="match-item" target="_blank">
                <div style="min-width:0">
                  <strong style="font-size:0.86rem;color:var(--navy-900)">${CampusUI.escapeHtml(d.title)}</strong>
                  <div class="text-xs text-muted">${CampusUI.escapeHtml(d.report_code)} • ${CampusUI.escapeHtml(d.location_name)}</div>
                </div>
                <span class="badge badge-pending">${d.similarity_score}% Similar</span>
              </a>`
              )
              .join('')}
          </div>`;
      }
    } catch (err) {
      CampusUI.toast(err.message, 'error');
    }
  }

  document.getElementById('check-matches-btn').addEventListener('click', runMatchCheck);

  let debounceTimer;
  ['title', 'category_id', 'location_id'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (document.getElementById('title').value.trim().length >= 4) runMatchCheck();
      }, 650);
    });
  });

  // Form Submit Handler
  const form = document.getElementById('report-form');
  const alertBox = document.getElementById('form-alert');
  const submitBtn = document.getElementById('submit-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.className = 'hidden';

    const formData = new FormData();
    formData.append('report_type', reportType);
    formData.append('title', document.getElementById('title').value.trim());
    formData.append('category_id', document.getElementById('category_id').value);
    formData.append('location_id', document.getElementById('location_id').value);
    formData.append('event_date', document.getElementById('event_date').value);
    formData.append('specific_spot', document.getElementById('specific_spot').value.trim());
    formData.append('brand', document.getElementById('brand').value.trim());
    formData.append('color', document.getElementById('color').value.trim());
    formData.append('description', document.getElementById('description').value.trim());
    formData.append('contact_info', document.getElementById('contact_info').value.trim());

    if (reportType === 'found') {
      formData.append('verification_question', document.getElementById('verification_question')?.value.trim() || '');
      formData.append('verification_answer', document.getElementById('verification_answer')?.value.trim() || '');
      formData.append('hidden_identifying_marks', document.getElementById('hidden_identifying_marks')?.value.trim() || '');
    }

    if (photoInput.files[0]) {
      formData.append('photo', photoInput.files[0]);
    }

    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = 'Submitting...';

    try {
      const res = await CampusAPI.upload('/items', formData, 'POST');
      CampusUI.toast(`Report ${res.data.report_code} submitted successfully!`, 'success');
      window.location.href = `/item-details.html?id=${encodeURIComponent(res.data.report_code)}&new=1`;
    } catch (err) {
      alertBox.className = 'alert alert-danger';
      alertBox.textContent = err.message;
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
})();
