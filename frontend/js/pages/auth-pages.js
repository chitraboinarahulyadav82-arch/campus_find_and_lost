(function initAuthPages() {
  const alertBox = document.getElementById('auth-alert');

  function showAlert(message, type = 'danger') {
    alertBox.className = `alert alert-${type}`;
    alertBox.textContent = message;
  }

  // Quick demo credential pills on login page
  document.querySelectorAll('.demo-fill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('email').value = btn.dataset.email;
      document.getElementById('password').value = 'Password123';
    });
  });

  // Login Handler
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('login-submit');
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;

      if (!email || !password) {
        return showAlert('Please enter both your email address and password.');
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';
      try {
        const res = await CampusAPI.post('/auth/login', { email, password }, { skipAuthRedirect: true });
        CampusAPI.setSession(res.data.token, res.data.user);
        CampusUI.toast(`Welcome back, ${res.data.user.full_name}!`, 'success');
        const redirect = CampusUI.getParam('redirect');
        window.location.href = redirect || CampusAuth.dashboardUrlForRole(res.data.user.role);
      } catch (err) {
        showAlert(err.message);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In to CampusFind';
      }
    });
  }

  // Registration Handler
  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('register-submit');
      const payload = {
        full_name: document.getElementById('full_name').value.trim(),
        email: document.getElementById('email').value.trim(),
        student_or_staff_id: document.getElementById('student_or_staff_id').value.trim(),
        department: document.getElementById('department').value.trim(),
        phone: document.getElementById('phone').value.trim(),
        password: document.getElementById('password').value,
      };

      if (!payload.full_name || !payload.email || !payload.password) {
        return showAlert('Please fill in all required fields.');
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating account...';
      try {
        const res = await CampusAPI.post('/auth/register', payload, { skipAuthRedirect: true });
        CampusAPI.setSession(res.data.token, res.data.user);
        CampusUI.toast('Account created! Redirecting to your dashboard...', 'success');
        setTimeout(() => {
          window.location.href = '/dashboard.html';
        }, 450);
      } catch (err) {
        showAlert(err.message);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create Account';
      }
    });
  }
})();
