const ROUTE_MAP = {
  '/': 'home',
  '/home': 'home',
  '/projects': 'projects',
  '/pending': 'pending_plan',
  '/approved': 'approved_plan',
  '/by-date': 'timeline',
  '/invites': 'invites',
  '/finance': 'finance',
  '/users': 'users',
  '/logs': 'logs',
  '/planning': 'pending_plan'
};

const NAV_TO_ROUTE = {
  home: '/',
  projects: '/projects',
  pending_plan: '/pending',
  approved_plan: '/approved',
  timeline: '/by-date',
  invites: '/invites',
  finance: '/finance',
  users: '/users',
  logs: '/logs'
};

function syncRouteFromLocation() {
  const path = window.location.pathname.toLowerCase();
  const hashRoute = window.location.hash.replace(/^#/, '').toLowerCase();
  if (hashRoute && ROUTE_MAP[hashRoute]) {
    STATE.nav = ROUTE_MAP[hashRoute];
    return;
  }
  const matchedKey = Object.keys(ROUTE_MAP).find(k => path === k || (k !== '/' && path.endsWith(k)));
  if (matchedKey) {
    STATE.nav = ROUTE_MAP[matchedKey];
  } else {
    STATE.nav = 'home';
  }
}

function pushRoutePath(navKey) {
  const targetPath = NAV_TO_ROUTE[navKey] || '/';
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
