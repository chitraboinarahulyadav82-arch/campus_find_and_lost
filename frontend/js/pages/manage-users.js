(async function initManageUsers() {
  const currentUser = await CampusAuth.requireAuth({ allowedRoles: ['admin'] });
  if (!currentUser) return;

  CampusAuth.renderAppShell({ user: currentUser, pageTitle: 'Manage Users', activeNav: 'manage-users' });

  const box = document.getElementById('users-table-box');
  const searchEl = document.getElementById('user-search');
  const roleEl = document.getElementById('user-role-filter');

  async function loadUsers() {
    box.innerHTML = CampusUI.renderLoading();
    try {
      const qs = new URLSearchParams();
      if (searchEl.value.trim()) qs.set('search', searchEl.value.trim());
      if (roleEl.value) qs.set('role', roleEl.value);

      const res = await CampusAPI.get(`/users?${qs.toString()}`);
      const users = res.data;

      if (!users.length) {
        box.innerHTML = CampusUI.renderEmpty({ title: 'No users found', message: 'Try changing your search filter.', iconName: 'users' });
        return;
      }

      box.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>User</th><th>ID / Dept</th><th>Role</th><th>Reports</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${users
                .map(
                  (u) => `
                <tr>
                  <td><strong>${CampusUI.escapeHtml(u.full_name)}</strong><div class="text-xs text-muted">${CampusUI.escapeHtml(u.email)}</div></td>
                  <td>${CampusUI.escapeHtml(u.student_or_staff_id || '—')}<div class="text-xs text-muted">${CampusUI.escapeHtml(u.department || '')}</div></td>
                  <td>${CampusUI.roleBadge(u.role)}</td>
                  <td class="text-sm">${u.reports_count || 0} / ${u.claims_count || 0} claims</td>
                  <td><span class="badge ${u.is_active ? 'badge-active' : 'badge-inactive'}">${u.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <div class="flex gap-1">
                      <button type="button" class="btn btn-outline btn-sm toggle-status-btn" data-id="${u.id}" data-active="${u.is_active ? '1' : '0'}" ${u.id === currentUser.id ? 'disabled' : ''}>
                        ${u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button type="button" class="btn btn-danger btn-sm del-user-btn" data-id="${u.id}" data-name="${CampusUI.escapeHtml(u.full_name)}" ${u.id === currentUser.id ? 'disabled' : ''}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      box.querySelectorAll('.toggle-status-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const isActive = btn.dataset.active === '1';
          try {
            await CampusAPI.put(`/users/${btn.dataset.id}`, { is_active: !isActive });
            CampusUI.toast(`User ${isActive ? 'deactivated' : 'activated'}.`, 'success');
            loadUsers();
          } catch (err) {
            CampusUI.toast(err.message, 'error');
          }
        });
      });

      box.querySelectorAll('.del-user-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm(`Delete user "${btn.dataset.name}" and their records?`)) return;
          try {
            await CampusAPI.del(`/users/${btn.dataset.id}`);
            CampusUI.toast('User deleted.', 'success');
            loadUsers();
          } catch (err) {
            CampusUI.toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      box.innerHTML = CampusUI.renderEmpty({ title: 'Error', message: err.message, iconName: 'alert' });
    }
  }

  document.getElementById('add-user-btn').addEventListener('click', () => {
    CampusUI.openModal({
      title: 'Create New Staff / Student / Admin Account',
      bodyHtml: `
        <div class="form-group"><label class="form-label">Full Name *</label><input type="text" id="nu-name" class="form-control" required /></div>
        <div class="form-group"><label class="form-label">Email *</label><input type="email" id="nu-email" class="form-control" required /></div>
        <div class="form-grid">
          <div class="form-group"><label class="form-label">Role</label><select id="nu-role" class="form-control"><option value="staff">Staff</option><option value="student">Student</option><option value="admin">Admin</option></select></div>
          <div class="form-group"><label class="form-label">ID Number</label><input type="text" id="nu-sid" class="form-control" placeholder="e.g. STF-205" /></div>
        </div>
        <div class="form-group mt-1"><label class="form-label">Department</label><input type="text" id="nu-dept" class="form-control" /></div>
        <div class="form-group"><label class="form-label">Temporary Password *</label><input type="text" id="nu-pass" class="form-control" value="Campus@123" /></div>
      `,
      footerHtml: `
        <button class="btn btn-outline" onclick="CampusUI.closeModal()">Cancel</button>
        <button class="btn btn-primary" id="nu-save">Create Account</button>
      `,
      onMount: (backdrop) => {
        backdrop.querySelector('#nu-save').addEventListener('click', async () => {
          try {
            await CampusAPI.post('/users', {
              full_name: backdrop.querySelector('#nu-name').value.trim(),
              email: backdrop.querySelector('#nu-email').value.trim(),
              role: backdrop.querySelector('#nu-role').value,
              student_or_staff_id: backdrop.querySelector('#nu-sid').value.trim(),
              department: backdrop.querySelector('#nu-dept').value.trim(),
              password: backdrop.querySelector('#nu-pass').value,
            });
            CampusUI.closeModal();
            CampusUI.toast('Account created!', 'success');
            loadUsers();
          } catch (err) {
            CampusUI.toast(err.message, 'error');
          }
        });
      },
    });
  });

  let t;
  searchEl.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(loadUsers, 300);
  });
  roleEl.addEventListener('change', loadUsers);
  loadUsers();
})();
