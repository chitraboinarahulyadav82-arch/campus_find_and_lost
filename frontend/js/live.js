'use strict';
(function connectLiveUpdates() {
  const script = document.createElement('script');
  script.src = '/socket.io/socket.io.js';
  script.onload = () => {
    const socket = window.io({ auth: { token: window.CampusAPI.getToken() } });
    const pending = new Map();
    function dispatch(type) {
      clearTimeout(pending.get(type));
      pending.set(type, setTimeout(() => {
        window.dispatchEvent(new CustomEvent('campus:' + type));
      }, 200));
    }
    for (const type of ['items:changed', 'activity:changed', 'notifications:changed']) {
      socket.on(type, () => dispatch(type));
    }
    let connectedBefore = false;
    socket.on('connect', () => {
      if (connectedBefore) {
        for (const type of ['items:changed', 'activity:changed', 'notifications:changed']) dispatch(type);
      }
      connectedBefore = true;
    });
    window.addEventListener('campus:notifications:changed', () => window.CampusAuth?.refreshUnreadBadge());
    // Read-only pages can safely refresh their data after an event.
    const pages = ['/','/index.html','/dashboard.html','/staff-dashboard.html','/item-details.html'];
    window.addEventListener('campus:items:changed', () => {
      if (pages.includes(location.pathname) && !document.querySelector('.modal-backdrop')) location.reload();
    });
  };
  document.head.appendChild(script);
})();
