(async function initProfile() {
  const user = await CampusAuth.requireAuth();
  if (!user) return;

  CampusAuth.renderAppShell({ user, pageTitle: 'My Profile', activeNav: 'profile' });

  function hydrateProfile(u) {
    document.getElementById('profile-avatar').textContent = CampusUI.initials(u.full_name);
    document.getElementById('profile-display-name').textContent = u.full_name;
    document.getElementById('profile-display-email').textContent = u.email;
    document.getElementById('profile-role-badge').innerHTML = CampusUI.roleBadge(u.role);
    document.getElementById('full_name').value = u.full_name || '';
    document.getElementById('student_or_staff_id').value = u.student_or_staff_id || '';
    document.getElementById('department').value = u.department || '';
    document.getElementById('phone').value = u.phone || '';
  }

  hydrateProfile(user);

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await CampusAPI.put(`/users/${user.id}`, {
        full_name: document.getElementById('full_name').value.trim(),
        student_or_staff_id: document.getElementById('student_or_staff_id').value.trim(),
        department: document.getElementById('department').value.trim(),
        phone: document.getElementById('phone').value.trim(),
      });
      localStorage.setItem('campusfind_user', JSON.stringify(res.data));
      hydrateProfile(res.data);
      CampusUI.toast('Profile updated successfully!', 'success');
    } catch (err) {
      CampusUI.toast(err.message, 'error');
    }
  });

  document.getElementById('password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const current_password = document.getElementById('current_password').value;
    const new_password = document.getElementById('new_password').value;
    const confirm_password = document.getElementById('confirm_password').value;
    if (new_password !== confirm_password) {
      return CampusUI.toast('New passwords do not match.', 'error');
    }
    try {
      await CampusAPI.put('/auth/change-password', { current_password, new_password });
      document.getElementById('password-form').reset();
      CampusUI.toast('Password updated successfully!', 'success');
    } catch (err) {
      CampusUI.toast(err.message, 'error');
    }
  });
})();
