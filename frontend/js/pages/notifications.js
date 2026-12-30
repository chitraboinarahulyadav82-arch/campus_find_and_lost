(async function initNotifications() {
  const user = await CampusAuth.requireAuth();
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'Notifications', activeNav: 'notifications' });

  const container = document.getElementById('notifications-container');
  const badge = document.getElementById('unread-summary');

  async function loadNotifications() {
    container.innerHTML = CampusUI.renderLoading();
    try {
      const res = await CampusAPI.get('/notifications');
      const items = res.data;
      badge.textContent = `${res.unread_count} Unread`;
      CampusAuth.refreshUnreadBadge();

      if (!items.length) {
        container.innerHTML = CampusUI.renderEmpty({
          title: 'All caught up!',
          message: 'You have no notifications right now.',
          iconName: 'bell',
        });
        return;
      }

      container.innerHTML = `
        <div class="notif-list">
          ${items
            .map(
              (n) => `
            <div class="notif-row ${n.is_read ? '' : 'unread'}">
              <div class="notif-dot"></div>
              <div style="flex:1;min-width:0;">
                <div class="flex justify-between items-center gap-1 flex-wrap">
                  <strong style="color:var(--navy-900);font-size:0.93rem">${CampusUI.escapeHtml(n.title)}</strong>
                  <span class="text-xs text-muted">${CampusUI.formatDateTime(n.created_at)}</span>
                </div>
                <p class="text-sm mt-1" style="color:var(--text-700)">${CampusUI.escapeHtml(n.message)}</p>
                <div class="flex gap-1 mt-1">
                  ${n.report_code ? `<a href="/item-details.html?id=${encodeURIComponent(n.report_code)}" class="btn btn-outline btn-sm">View Item</a>` : ''}
                  ${!n.is_read ? `<button type="button" class="btn btn-sm btn-accent mark-read-btn" data-id="${n.id}">Mark Read</button>` : ''}
                </div>
              </div>
            </div>`
            )
            .join('')}
        </div>
      `;

      container.querySelectorAll('.mark-read-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await CampusAPI.put(`/notifications/${btn.dataset.id}/read`, {});
            loadNotifications();
          } catch (err) {
            CampusUI.toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      container.innerHTML = CampusUI.renderEmpty({ title: 'Error', message: err.message, iconName: 'alert' });
    }
  }

  document.getElementById('mark-all-read-btn').addEventListener('click', async () => {
    try {
      await CampusAPI.put('/notifications/read-all', {});
      CampusUI.toast('All notifications marked as read.', 'success');
      loadNotifications();
    } catch (err) {
      CampusUI.toast(err.message, 'error');
    }
  });

  window.addEventListener('campus:notifications:changed', loadNotifications);
  loadNotifications();
})();
