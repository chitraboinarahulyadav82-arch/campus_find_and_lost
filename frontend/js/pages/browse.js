(async function initBrowsePage() {
  CampusAuth.renderPublicNavbar('browse');
  await CampusAuth.populateSelectMeta('filter-category', 'filter-location', true);

  let currentPage = 1;

  const grid = document.getElementById('items-grid');
  const paginationBar = document.getElementById('pagination-bar');
  const metaEl = document.getElementById('results-meta');

  async function loadItems(page = 1) {
    currentPage = page;
    grid.innerHTML = CampusUI.renderLoading('Searching campus database...');
    paginationBar.innerHTML = '';

    const params = new URLSearchParams();
    const search = document.getElementById('filter-search').value.trim();
    const type = document.getElementById('filter-type').value;
    const category = document.getElementById('filter-category').value;
    const location = document.getElementById('filter-location').value;
    const status = document.getElementById('filter-status').value;
    const dateFrom = document.getElementById('filter-date-from').value;
    const dateTo = document.getElementById('filter-date-to').value;
    const sort = document.getElementById('filter-sort').value;

    if (search) params.set('search', search);
    if (type) params.set('type', type);
    if (category) params.set('category_id', category);
    if (location) params.set('location_id', location);
    if (status) params.set('status', status);
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    params.set('sort', sort);
    params.set('page', page);
    params.set('limit', 9);

    try {
      const res = await CampusAPI.get(`/items?${params.toString()}`, { skipAuthRedirect: true });
      const { data: items, pagination, source } = res;

      metaEl.textContent = `${pagination.total} item(s) found • queried via ${source.toUpperCase()}`;

      if (!items.length) {
        grid.innerHTML = CampusUI.renderEmpty({
          title: 'No matching items found',
          message: 'Try clearing some filters or switching between Lost and Found items.',
          iconName: 'search',
          actionHtml: '<a href="/report-lost.html" class="btn btn-primary btn-sm">Report Lost Item</a>',
        });
        return;
      }

      grid.innerHTML = items.map(CampusUI.renderItemCard).join('');

      if (pagination.pages > 1) {
        let html = `<button class="page-btn" ${page <= 1 ? 'disabled' : ''} data-page="${page - 1}">Prev</button>`;
        for (let p = 1; p <= pagination.pages; p++) {
          html += `<button class="page-btn ${p === page ? 'active' : ''}" data-page="${p}">${p}</button>`;
        }
        html += `<button class="page-btn" ${page >= pagination.pages ? 'disabled' : ''} data-page="${page + 1}">Next</button>`;
        paginationBar.innerHTML = html;
        paginationBar.querySelectorAll('button[data-page]').forEach((btn) => {
          btn.addEventListener('click', () => loadItems(Number(btn.dataset.page)));
        });
      }
    } catch (err) {
      grid.innerHTML = CampusUI.renderEmpty({
        title: 'Search failed',
        message: err.message,
        iconName: 'alert',
      });
    }
  }

  document.getElementById('browse-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadItems(1);
  });

  ['filter-type', 'filter-category', 'filter-location', 'filter-status', 'filter-date-from', 'filter-date-to', 'filter-sort'].forEach((id) => {
    document.getElementById(id).addEventListener('change', () => loadItems(1));
  });

  document.getElementById('reset-filters-btn').addEventListener('click', () => {
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-type').value = 'all';
    document.getElementById('filter-category').value = '';
    document.getElementById('filter-location').value = '';
    document.getElementById('filter-status').value = '';
    document.getElementById('filter-date-from').value = '';
    document.getElementById('filter-date-to').value = '';
    document.getElementById('filter-sort').value = 'newest';
    loadItems(1);
  });

  // Read optional query params from URL
  const urlType = CampusUI.getParam('type');
  if (urlType) document.getElementById('filter-type').value = urlType;
  const urlSearch = CampusUI.getParam('search');
  if (urlSearch) document.getElementById('filter-search').value = urlSearch;

  window.addEventListener('campus:items:changed', () => loadItems(currentPage));
  loadItems(1);
})();
