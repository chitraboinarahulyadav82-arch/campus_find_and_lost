(async function initLandingPage() {
  CampusAuth.renderPublicNavbar('home');
  const grid = document.getElementById('recent-items-grid');
  grid.innerHTML = CampusUI.renderLoading('Loading recently reported items...');

  try {
    const res = await CampusAPI.get('/public/overview', { skipAuthRedirect: true });
    const { stats, recent_items } = res.data;

    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setText('hero-total-items', stats.total_reports);
    setText('hero-found-items', stats.total_found);
    setText('hero-recovered-items', stats.total_recovered);
    setText('hero-recovery-rate', `${stats.recovery_rate}%`);

    setText('stat-total-reports', stats.total_reports);
    setText('stat-lost-items', stats.total_lost);
    setText('stat-recovered-items', stats.total_recovered);
    setText('stat-active-users', stats.active_users);

    if (!recent_items.length) {
      grid.innerHTML = CampusUI.renderEmpty({
        title: 'No items reported yet',
        message: 'Be the first to report a lost or found item on CampusFind.',
        actionHtml: '<a href="/report-found.html" class="btn btn-primary btn-sm">Report Found Item</a>',
      });
    } else {
      grid.innerHTML = recent_items.map(CampusUI.renderItemCard).join('');
    }
  } catch (err) {
    grid.innerHTML = CampusUI.renderEmpty({
      title: 'Unable to load recent items',
      message: err.message,
      iconName: 'alert',
    });
  }
})();
