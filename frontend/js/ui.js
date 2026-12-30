/* ==========================================================================
   CampusFind UI Utilities: SVG Icons, Escape, Toasts, Modals, Badges, Timeline
   ========================================================================== */
(function initUI() {
  const ICONS = {
    compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
    home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    plusCircle: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="14" y2="17"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
    mapPin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    sparkles: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>',
  };

  function icon(name, size = 18) {
    const body = ICONS[name] || ICONS.box;
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function formatDateTime(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(String(dateStr).includes('T') ? dateStr : `${dateStr}Z`);
    if (Number.isNaN(d.getTime())) return escapeHtml(dateStr);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function statusBadge(status) {
    const key = String(status || '').toLowerCase().replace(/\s+/g, '-');
    return `<span class="badge badge-${escapeHtml(key)}">${escapeHtml(status)}</span>`;
  }

  function typeBadge(type) {
    const isLost = String(type).toLowerCase() === 'lost';
    return `<span class="badge ${isLost ? 'badge-lost' : 'badge-found'}">${isLost ? 'LOST' : 'FOUND'}</span>`;
  }

  function roleBadge(role) {
    const r = String(role || 'student').toLowerCase();
    return `<span class="badge badge-role-${escapeHtml(r)}">${escapeHtml(r.toUpperCase())}</span>`;
  }

  function getToastContainer() {
    let el = document.getElementById('toast-container');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast-container';
      el.className = 'toast-container';
      document.body.appendChild(el);
    }
    return el;
  }

  function toast(message, type = 'info', duration = 4000) {
    const container = getToastContainer();
    const div = document.createElement('div');
    div.className = `toast ${type}`;
    div.innerHTML = `${icon(type === 'success' ? 'checkCircle' : type === 'error' ? 'alert' : 'bell', 18)}<span>${escapeHtml(message)}</span>`;
    container.appendChild(div);
    setTimeout(() => {
      div.style.opacity = '0';
      div.style.transition = 'opacity 0.25s ease';
      setTimeout(() => div.remove(), 260);
    }, duration);
  }

  function openModal({ title, bodyHtml, footerHtml = '', onMount = null }) {
    closeModal();
    const backdrop = document.createElement('div');
    backdrop.id = 'campus-modal';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-box" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="modal-close" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.querySelector('.modal-close').addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    if (typeof onMount === 'function') onMount(backdrop);
    return backdrop;
  }

  function closeModal() {
    const existing = document.getElementById('campus-modal');
    if (existing) existing.remove();
  }

  function renderLoading(message = 'Loading records...') {
    return `<div class="loading-state"><div class="spinner"></div><p>${escapeHtml(message)}</p></div>`;
  }

  function renderEmpty({ title = 'No records found', message = 'Try adjusting your filters or check back later.', actionHtml = '', iconName = 'box' } = {}) {
    return `
      <div class="empty-state">
        <div class="empty-icon">${icon(iconName, 26)}</div>
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(message)}</p>
        ${actionHtml}
      </div>
    `;
  }

  function itemPlaceholderImage(type = 'found') {
    const color = type === 'lost' ? '#0B2545' : '#2B8AE2';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><rect width="640" height="400" fill="#e8f1fb"/><circle cx="320" cy="180" r="56" fill="${color}" opacity="0.14"/><text x="320" y="190" text-anchor="middle" font-family="Segoe UI, Arial" font-size="22" font-weight="700" fill="${color}">CampusFind</text><text x="320" y="270" text-anchor="middle" font-family="Segoe UI, Arial" font-size="14" fill="#60738d">No photograph uploaded</text></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function renderItemCard(item) {
    const imgUrl = item.primary_image_url || itemPlaceholderImage(item.report_type);
    return `
      <a class="item-card" href="/item-details.html?id=${encodeURIComponent(item.report_code || item.id)}">
        <div class="item-thumb">
          <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.title)}" loading="lazy" />
          <div class="type-pill">${typeBadge(item.report_type)}</div>
          <div class="status-pill">${statusBadge(item.status)}</div>
        </div>
        <div class="item-body">
          <div class="item-code">${escapeHtml(item.report_code || `#${item.id}`)}</div>
          <div class="item-title">${escapeHtml(item.title)}</div>
          <p class="item-desc">${escapeHtml(item.short_description || '')}</p>
          <div class="item-meta">
            <span>${icon('tag', 13)} ${escapeHtml(item.category_name || '')}</span>
            <span>${icon('mapPin', 13)} ${escapeHtml(item.location_name || '')}</span>
            <span>${icon('calendar', 13)} ${formatDate(item.event_date)}</span>
          </div>
        </div>
      </a>
    `;
  }

  function renderTimeline(entries = []) {
    if (!entries.length) {
      return renderEmpty({ title: 'No timeline entries yet', message: 'Updates will appear here as this item progresses.', iconName: 'clock' });
    }
    return `
      <div class="timeline">
        ${entries
          .map(
            (e) => `
          <div class="timeline-item ${String(e.status).toLowerCase() === 'recovered' ? 'recovered' : ''}">
            <div class="timeline-dot"></div>
            <div class="timeline-stage">${escapeHtml(e.stage)} ${statusBadge(e.status)}</div>
            ${e.note ? `<div class="timeline-note">${escapeHtml(e.note)}</div>` : ''}
            <div class="timeline-time">${formatDateTime(e.timestamp)} ${e.actorName ? `• by ${escapeHtml(e.actorName)}` : ''}</div>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  function initials(name) {
    return String(name || 'U')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');
  }

  function getParam(name) {
    return new URLSearchParams(window.location.search).get(name);
  }

  window.CampusUI = {
    icon,
    escapeHtml,
    formatDate,
    formatDateTime,
    statusBadge,
    typeBadge,
    roleBadge,
    toast,
    openModal,
    closeModal,
    renderLoading,
    renderEmpty,
    renderItemCard,
    renderTimeline,
    itemPlaceholderImage,
    initials,
    getParam,
  };
})();
