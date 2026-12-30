/* ==========================================================================
   CampusFind API Client – Handles JWT Auth, Multipart Uploads, Error Mapping
   ========================================================================== */
(function initApi() {
  const BASE_URL = '/api';
  const TOKEN_KEY = 'campusfind_token';
  const USER_KEY = 'campusfind_user';

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setSession(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function getCachedUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  async function request(endpoint, options = {}) {
    const token = getToken();
    const isFormData = options.body instanceof FormData;
    const headers = { ...(options.headers || {}) };

    if (!isFormData && options.body && typeof options.body === 'object') {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const fetchOptions = {
      method: options.method || 'GET',
      headers,
      body: isFormData
        ? options.body
        : options.body && typeof options.body === 'object'
        ? JSON.stringify(options.body)
        : options.body,
    };

    const response = await fetch(`${BASE_URL}${endpoint}`, fetchOptions);
    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      if (response.status === 401 && !options.skipAuthRedirect) {
        clearSession();
        const currentPage = window.location.pathname;
        if (!currentPage.includes('login') && !currentPage.includes('register') && currentPage !== '/') {
          window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        }
      }
      const message =
        (typeof payload === 'object' && payload?.message) ||
        `Request failed (${response.status})`;
      const err = new Error(message);
      err.status = response.status;
      err.details = payload?.details || null;
      throw err;
    }

    return payload;
  }

  function authorizedFileUrl(url, download = false) {
    if (!url) return '';
    const token = getToken();
    const sep = url.includes('?') ? '&' : '?';
    let out = `${url}`;
    if (download) out += `${sep}download=true`;
    if (token && url.includes('/proofs/')) {
      out += `${out.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
    }
    return out;
  }

  window.CampusAPI = {
    getToken,
    setSession,
    clearSession,
    getCachedUser,
    authorizedFileUrl,
    get: (url, opts) => request(url, { ...opts, method: 'GET' }),
    post: (url, body, opts) => request(url, { ...opts, method: 'POST', body }),
    put: (url, body, opts) => request(url, { ...opts, method: 'PUT', body }),
    del: (url, opts) => request(url, { ...opts, method: 'DELETE' }),
    upload: (url, formData, method = 'POST') =>
      request(url, { method, body: formData }),
  };
  const live = document.createElement('script');
  live.src = '/js/live.js';
  document.head.appendChild(live);
})();
