const ROUTE_MAP = {
  '/projects': 'projects',
  '/by-date': 'timeline',
  '/agreed': 'agreed',
  '/invites': 'invites',
  '/ai': 'ai',
  '/finance': 'finance',
  '/users': 'users',
  '/logs': 'logs',
  '/planning': 'planning'
};

const NAV_TO_ROUTE = {
  projects: '/projects',
  timeline: '/by-date',
  agreed: '/agreed',
  invites: '/invites',
  ai: '/ai',
  finance: '/finance',
  users: '/users',
  logs: '/logs',
  planning: '/planning'
};

function getPlanningEmails() {
  try {
    return JSON.parse(localStorage.getItem(PLANNING_ACCESS_KEY) || '[]').map(e => String(e).toLowerCase());
  } catch (e) {
    return [];
  }
}

function hasPlanningOnlyAccess(u) {
  if (!u || String(u.Role || '').toLowerCase() === 'admin') return false;
  return getPlanningEmails().includes(String(u.Email || '').toLowerCase());
}

function syncRouteFromLocation() {
  const path = window.location.pathname.toLowerCase();
  const hashRoute = window.location.hash.replace(/^#/, '').toLowerCase();
  if (hashRoute && ROUTE_MAP[hashRoute]) {
    STATE.nav = ROUTE_MAP[hashRoute];
    return;
  }
  const matchedKey = Object.keys(ROUTE_MAP).find(k => path === k || path.endsWith(k));
  if (matchedKey) {
    STATE.nav = ROUTE_MAP[matchedKey];
  }
}

function pushRoutePath(navKey) {
  const targetPath = NAV_TO_ROUTE[navKey] || '/projects';
  STATE.nav = navKey;
  STATE.selectedProjectId = null;
  try {
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ nav: navKey }, '', targetPath);
    }
  } catch (e) {
    window.location.hash = '#' + targetPath;
  }
}

window.addEventListener('popstate', () => {
  syncRouteFromLocation();
  render();
});
