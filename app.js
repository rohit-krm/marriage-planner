const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby7CvtOC7Ho2nGxwmnZiaXUkHBQ3BaSWcfSyAkimXYZaf8vj8E8auzBbdfZhul7v2UO/exec';
const VERIFIED_CLIENT_ID = '31856310794-bs4ujmvpgbgkqmmvmruulodvlh4g10e3.apps.googleusercontent.com';

const CACHE_KEY = 'vivah_v21_cache';
const QUEUE_KEY = 'vivah_v21_queue';
const TOKEN_KEY = 'vivah_v21_token';
const SESSION_KEY = 'vivah_v21_session';
const WEDDING_TARGET_MS = new Date('2027-05-05T00:00:00+05:30').getTime();

let STATE = {
  idToken: localStorage.getItem(TOKEN_KEY) || '',
  sessionUser: JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'),
  data: null,
  nav: 'home',
  selectedProjectId: null,
  dirFilter: 'ALL',
  logScope: 'MINE',
  logUserFilter: 'ALL',
  logDateFilter: '',
  lang: localStorage.getItem('vivah_lang_pref') || 'HI',
  scale: parseFloat(localStorage.getItem('vivah_scale') || '1'),
  busy: false
};

document.documentElement.style.setProperty('--scale', STATE.scale);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.unregister())).catch(() => {});
}

window.addEventListener('online', () => { updateSyncBadge(); syncOfflineQueue(); });
window.addEventListener('offline', () => updateSyncBadge());

setInterval(() => {
  if (STATE.nav === 'home' && STATE.data) updateCountdownDom();
}, 1000);

function setGlobalLoading(show, text = 'लोड हो रहा है...') {
  document.getElementById('globalLoaderText').innerText = text;
  document.getElementById('globalLoader').classList.toggle('hidden', !show);
}

function setSyncingState(isSyncing) {
  const r = document.getElementById('refreshBtn');
  if (isSyncing) {
    if (r) { r.disabled = true; r.innerHTML = `<span class="spinner-sm"></span>`; }
  } else {
    if (r) { r.disabled = false; r.innerHTML = ICONS.refresh; }
    updateSyncBadge();
  }
}

function formatDateOnly(val) {
  if (!val) return '';
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(s);
  if (isNaN(d.getTime())) return s.slice(0, 10);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function formatDateTimeAmPm(val) {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  let hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${dd}/${mm}/${yyyy}, ${String(hours).padStart(2, '0')}:${mins} ${ampm}`;
}

function formatShortCommentDateTime(rawStamp) {
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const d = rawStamp ? new Date(rawStamp) : new Date();
  const valid = !isNaN(d.getTime()) ? d : new Date();
  const day = String(valid.getDate()).padStart(2, '0');
  const mon = months[valid.getMonth()];
  let hours = valid.getHours();
  const mins = String(valid.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${day} ${mon}, ${String(hours).padStart(2, '0')}:${mins} ${ampm}`;
}

(function checkRedirectHash() {
  if (window.location.hash && window.location.hash.includes('id_token=')) {
    const params = new URLSearchParams(window.location.hash.substring(1));
    const idToken = params.get('id_token');
    if (idToken) {
      STATE.idToken = idToken;
      localStorage.setItem(TOKEN_KEY, idToken);
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }
})();

window.onload = () => {
  if (typeof hydrateStaticIcons === 'function') hydrateStaticIcons();
  if (typeof syncRouteFromLocation === 'function') syncRouteFromLocation();

  const cached = localStorage.getItem(CACHE_KEY);
  if (cached && (STATE.idToken || STATE.sessionUser)) {
    STATE.data = JSON.parse(cached);
    if (!localStorage.getItem('vivah_lang_pref') && STATE.data.defaultLang) {
      STATE.lang = STATE.data.defaultLang;
    }
    bootUI(false);
  }
  if (STATE.idToken) {
    refreshFromServer(true, !cached);
  } else if (!STATE.sessionUser) {
    initGoogleButton();
  }
};

function launchGoogleOAuthPopup() {
  const statusEl = document.getElementById('loginStatus');
  const authUrl =
    'https://accounts.google.com/o/oauth2/v2/auth' +
    '?client_id=' + encodeURIComponent(VERIFIED_CLIENT_ID) +
    '&redirect_uri=' + encodeURIComponent(window.location.origin) +
    '&response_type=' + encodeURIComponent('token id_token') +
    '&scope=' + encodeURIComponent('openid email profile') +
    '&nonce=' + encodeURIComponent('vivah_' + Date.now()) +
    '&prompt=select_account';

  const w = 480, h = 600;
  const left = Math.max(0, (window.screen.width - w) / 2);
  const top = Math.max(0, (window.screen.height - h) / 2);
  const popup = window.open(authUrl, 'GoogleSignIn', `width=${w},height=${h},top=${top},left=${left}`);
  if (!popup) { window.location.href = authUrl; return; }

  statusEl.innerText = 'Google से साइन इन पूरा करें...';
  const timer = setInterval(() => {
    try {
      if (popup.closed) {
        clearInterval(timer);
        statusEl.innerText = 'लॉगिन रद्द हुआ। पुनः प्रयास करें।';
        return;
      }
      if (popup.location.origin === window.location.origin && popup.location.hash) {
        const params = new URLSearchParams(popup.location.hash.substring(1));
        const idToken = params.get('id_token');
        popup.close();
        clearInterval(timer);
        if (idToken) {
          STATE.idToken = idToken;
          localStorage.setItem(TOKEN_KEY, idToken);
          document.getElementById('googleBtnWrap').innerHTML = '<div class="spinner"></div>';
          statusEl.innerText = 'परिवार एक्सेस की जाँच हो रही है...';
          refreshFromServer(true, true);
        }
      }
    } catch (e) {}
  }, 300);
}

function initGoogleButton() {
  const statusEl = document.getElementById('loginStatus');
  const btnWrap = document.getElementById('googleBtnWrap');
  statusEl.innerText = 'अपने परिवार Gmail से लॉगिन करें';
  btnWrap.innerHTML = `
    <button onclick="launchGoogleOAuthPopup()" class="w-full max-w-[260px] py-2.5 px-4 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white text-sm font-semibold shadow-md flex items-center justify-center gap-2.5 transition cursor-pointer">
      <span class="w-5 h-5 rounded-full bg-white text-[#1A73E8] font-extrabold text-xs flex items-center justify-center">G</span>
      <span>Google से लॉगिन करें</span>
    </button>
  `;
}

async function api(payload) {
  payload.idToken = STATE.idToken;
  const res = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return await res.json();
}

async function refreshFromServer(checkPin = false, showOverlay = false) {
  if (STATE.busy) return;
  STATE.busy = true;
  if (showOverlay) setGlobalLoading(true, 'डेटा लोड हो रहा है...');
  setSyncingState(true);
  try {
    const res = await api({ action: 'bootstrap' });
    setGlobalLoading(false);
    setSyncingState(false);
    STATE.busy = false;
    if (res.status === 'pending_approval') {
      document.getElementById('loginScreen').classList.add('hidden');
      document.getElementById('pendingScreen').classList.remove('hidden');
      document.getElementById('pendingText').innerText = res.message;
      return;
    }
    if (res.status !== 'ok') {
      if (!STATE.data) {
        localStorage.removeItem(TOKEN_KEY);
        document.getElementById('loginStatus').innerText = res.message || 'कृपया दोबारा लॉगिन करें';
        initGoogleButton();
      }
      return;
    }
    STATE.data = res.data;
    STATE.sessionUser = res.data.user;
    if (!localStorage.getItem('vivah_lang_pref') && res.data.defaultLang) {
      STATE.lang = res.data.defaultLang;
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(STATE.data));
    localStorage.setItem(SESSION_KEY, JSON.stringify(STATE.sessionUser));
    bootUI(checkPin);
  } catch (e) {
    setGlobalLoading(false);
    setSyncingState(false);
    STATE.busy = false;
    if (!STATE.data) initGoogleButton();
  }
}

function isAdminUser(u) {
  return u && String(u.Role || '').toLowerCase() === 'admin';
}

function bootUI(checkPin) {
  const u = STATE.data.user;
  const admin = isAdminUser(u);
  const planningOnly = Boolean(u.Planning_Access) && !admin;

  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('pendingScreen').classList.add('hidden');
  if (checkPin && u.PIN && u.PIN.length === 4 && !sessionStorage.getItem('pin_ok')) {
    document.getElementById('pinScreen').classList.remove('hidden');
    return;
  }
  document.getElementById('pinScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');

  const av = document.getElementById('avatarBtn');
  av.innerHTML = u.picture ? `<img src="${u.picture}" class="w-full h-full object-cover"/>` : (u.Name || 'U')[0].toUpperCase();
  document.getElementById('profName').innerText = u.Name;
  document.getElementById('profRole').innerText = `${u.Role} • ${u.Email}`;

  if (planningOnly && !['pending_plan', 'approved_plan'].includes(STATE.nav)) {
    STATE.nav = 'pending_plan';
  }

  document.getElementById('leftDrawer').classList.toggle('hidden', planningOnly);
  document.querySelectorAll('nav.md\:hidden').forEach(n => n.classList.toggle('hidden', planningOnly));

  document.getElementById('navFinanceDrawer').classList.toggle('hidden', !u.Finance_Access);
  document.getElementById('navUsersDrawer').classList.toggle('hidden', !admin);
  document.getElementById('navBackupDrawer').classList.toggle('hidden', !admin);

  const menuBtn = document.querySelector('header button[onclick*="toggleDrawer"]');
  if (menuBtn) menuBtn.classList.toggle('hidden', planningOnly);

  if (typeof applyStaticTranslations === 'function') applyStaticTranslations();
  updatePlanningCounts();
  updateSyncBadge();
  render();
}

function updatePlanningCounts() {
  const tasks = (STATE.data && STATE.data.tasks) || [];
  const active = tasks.filter(t => t.Agreement !== 'Skipped');
  const approvedCount = active.filter(t => t.Agreement === 'Agreed').length;
  const pendingCount = active.filter(t => t.Agreement !== 'Agreed').length;

  ['cntPendingPlan', 'cntTabPending'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerText = pendingCount;
  });
  ['cntApprovedPlan', 'cntTabApproved'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerText = approvedCount;
  });
}

function verifyPin() {
  if (document.getElementById('pinInput').value.trim() === String(STATE.data.user.PIN)) {
    sessionStorage.setItem('pin_ok', '1');
    bootUI(false);
  } else {
    document.getElementById('pinError').innerText = 'गलत पिन';
  }
}

function logoutUser() { localStorage.clear(); sessionStorage.clear(); location.reload(); }
function adjustScale(d) {
  STATE.scale = Math.min(1.25, Math.max(0.88, +(STATE.scale + d).toFixed(2)));
  localStorage.setItem('vivah_scale', STATE.scale);
  document.documentElement.style.setProperty('--scale', STATE.scale);
}

function executeServerAction(payload, optimistic) {
  if (optimistic) optimistic();
  localStorage.setItem(CACHE_KEY, JSON.stringify(STATE.data));
  updatePlanningCounts();
  render();

  if (!navigator.onLine) {
    const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    q.push(payload);
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
    updateSyncBadge();
    return;
  }

  setSyncingState(true);
  api(payload).then(r => {
    setSyncingState(false);
    if (r.status !== 'ok') alert(r.message || 'सिंक त्रुटि');
  }).catch(() => {
    setSyncingState(false);
  });
}

async function syncOfflineQueue() {
  const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  if (!q.length || !navigator.onLine) return;
  setSyncingState(true);
  const r = await api({ action: 'batchSync', queue: q });
  setSyncingState(false);
  if (r.status === 'ok') { localStorage.removeItem(QUEUE_KEY); updateSyncBadge(); }
}

function updateSyncBadge() {
  const b = document.getElementById('syncBadge');
  const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  if (!navigator.onLine) {
    b.className = 'mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800';
    b.innerText = `${tStr('offline')} (${q.length})`;
  } else {
    b.className = 'mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800';
    b.innerText = tStr('liveSynced');
  }
}

function highlightNav() {
  document.querySelectorAll('.nav-link').forEach(btn => btn.classList.toggle('nav-active', btn.dataset.nav === STATE.nav));
  document.querySelectorAll('.b-tab').forEach(tab => {
    const active = tab.dataset.tab === STATE.nav;
    tab.classList.toggle('text-crimson', active);
    tab.classList.toggle('bg-crimsonSoft', active);
    tab.classList.toggle('font-bold', active);
  });
}

function toggleDrawer(open) {
  document.getElementById('leftDrawer').classList.toggle('open', open);
  document.getElementById('drawerOverlay').classList.toggle('hidden', !open);
}
function toggleProfileMenu() { document.getElementById('profileMenu').classList.toggle('hidden'); }
function closeAllMenus() {
  document.getElementById('leftDrawer').classList.remove('open');
  document.getElementById('drawerOverlay').classList.add('hidden');
  document.getElementById('profileMenu').classList.add('hidden');
}
function openNav(navKey) {
  if (typeof pushRoutePath === 'function') pushRoutePath(navKey);
  else { STATE.nav = navKey; STATE.selectedProjectId = null; }
  closeAllMenus();
  render();
}

function inr(n) { return (n === null || n === undefined) ? '—' : '₹' + Number(n).toLocaleString('en-IN'); }

function computeCountdownParts() {
  const diff = Math.max(0, WEDDING_TARGET_MS - Date.now());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  const secs = Math.floor((diff / 1000) % 60);
  return { days, hours, mins, secs };
}

function updateCountdownDom() {
  const { days, hours, mins, secs } = computeCountdownParts();
  const dEl = document.getElementById('cdDays');
  const hmsEl = document.getElementById('cdHms');
  if (dEl) dEl.innerText = `${days} दिन`;
  if (hmsEl) hmsEl.innerText = `${String(hours).padStart(2,'0')} घंटे ${String(mins).padStart(2,'0')} मिनट ${String(secs).padStart(2,'0')} सेकंड बाकी`;
}

function render() {
  const el = document.getElementById('mainView');
  if (!STATE.data) return;
  updatePlanningCounts();
  highlightNav();

  const u = STATE.data.user;
  const admin = isAdminUser(u);
  const planningOnly = Boolean(u.Planning_Access) && !admin;

  if (planningOnly && !['pending_plan', 'approved_plan'].includes(STATE.nav)) {
    STATE.nav = 'pending_plan';
  }

  if (STATE.selectedProjectId && ['projects', 'pending_plan', 'approved_plan'].includes(STATE.nav)) {
    return renderProjectDrilldown(el, STATE.selectedProjectId);
  }

  switch (STATE.nav) {
    case 'home': renderHomeTab(el); break;
    case 'projects': renderProjectsTab(el); break;
    case 'pending_plan': renderPendingPlanningTab(el, planningOnly); break;
    case 'approved_plan': renderApprovedPlanningTab(el, planningOnly); break;
    case 'timeline': renderDateTimelineTab(el); break;
    case 'invites': renderInvitesTab(el); break;
    case 'finance': renderFinanceTab(el); break;
    case 'users': renderUsersTab(el); break;
    case 'logs': renderLogsTab(el); break;
    default: renderHomeTab(el);
  }
}

function renderHomeTab(el) {
  const d = STATE.data;
  const activeTasks = (d.tasks || []).filter(t => t.Agreement !== 'Skipped');
  const approvedCount = activeTasks.filter(t => t.Agreement === 'Agreed').length;
  const pendingCount = activeTasks.length - approvedCount;
  const sentCards = (d.invitations || []).filter(i => i.Status === 'Delivered').length;
  const totalCards = (d.invitations || []).length;
  const { days, hours, mins, secs } = computeCountdownParts();

  el.innerHTML = `
    <div class="bg-gradient-to-br from-crimson to-[#5C0D26] text-white rounded-3xl p-5 shadow-md mb-4">
      <div class="text-xs font-bold uppercase tracking-wider text-amber-200">शुभ विवाह • 5 मई</div>
      <div id="cdDays" class="text-4xl sm:text-5xl font-extrabold mt-1 tracking-tight">${days} दिन</div>
      <div id="cdHms" class="text-xs sm:text-sm text-rose-100 mt-1.5 font-medium">${String(hours).padStart(2,'0')} घंटे ${String(mins).padStart(2,'0')} मिनट ${String(secs).padStart(2,'0')} सेकंड बाकी</div>
    </div>

    <div class="grid grid-cols-3 gap-2.5 mb-4">
      <div onclick="openNav('pending_plan')" class="bg-white border border-stone-200 rounded-2xl p-3.5 cursor-pointer hover:border-red-300">
        <div class="text-[11px] text-stone-500">बाकी काम</div>
        <div class="text-xl font-extrabold text-red-600 mt-0.5">${pendingCount}</div>
      </div>
      <div onclick="openNav('approved_plan')" class="bg-white border border-stone-200 rounded-2xl p-3.5 cursor-pointer hover:border-emerald-300">
        <div class="text-[11px] text-stone-500">पक्के काम</div>
        <div class="text-xl font-extrabold text-emerald-700 mt-0.5">${approvedCount}</div>
      </div>
      <div onclick="openNav('invites')" class="bg-white border border-stone-200 rounded-2xl p-3.5 cursor-pointer hover:border-crimson/40">
        <div class="text-[11px] text-stone-500">निमंत्रण कार्ड</div>
        <div class="text-xl font-extrabold text-crimson mt-0.5">${sentCards}/${totalCards}</div>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-2.5">
      <button onclick="openNav('projects')" class="bg-white border border-stone-200 hover:border-crimson/50 rounded-2xl p-3.5 text-left cursor-pointer">
        <div class="text-sm font-extrabold text-stone-900">${tStr('weddingProjects')}</div>
        <div class="text-xs text-stone-500 mt-0.5">${(d.projects || []).length} प्रोजेक्ट्स देखें</div>
      </button>
      <button onclick="openNav('timeline')" class="bg-white border border-stone-200 hover:border-crimson/50 rounded-2xl p-3.5 text-left cursor-pointer">
        <div class="text-sm font-extrabold text-stone-900">${tStr('byDate')}</div>
        <div class="text-xs text-stone-500 mt-0.5">तारीख अनुसार काम देखें</div>
      </button>
    </div>
  `;
}

function renderProjectsTab(el) {
  const d = STATE.data, u = d.user;
  const admin = isAdminUser(u);

  let html = `
    <div class="flex items-center justify-between mb-3.5">
      <div>
        <h2 class="text-xl font-extrabold text-stone-900">${tStr('weddingProjects')}</h2>
        <p class="text-xs text-stone-500">${tStr('projectsSub')}</p>
      </div>
      ${admin ? `<button onclick="openNewProjectModal()" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow-sm cursor-pointer">${tStr('newProject')}</button>` : ''}
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
  `;

  (d.projects || []).forEach(p => {
    const pTasks = (d.tasks || []).filter(t => t.Project_ID === p.Project_ID && t.Agreement !== 'Skipped');
    const agreedT = pTasks.filter(t => t.Agreement === 'Agreed').length;
    html += `
      <div onclick="STATE.selectedProjectId='${p.Project_ID}';render()" class="bg-white border border-stone-200 hover:border-crimson/50 rounded-2xl p-4 shadow-2xs cursor-pointer transition">
        <div class="text-base font-extrabold text-stone-900">${p.Project_Name}</div>
        <div class="mt-2 flex items-center justify-between text-xs text-stone-500 pt-2 border-t border-stone-100">
          <span class="inline-flex items-center gap-1">${ICONS.calendar}<span>${formatDateOnly(p.Deadline) || 'तारीख तय नहीं'}</span></span>
          <span class="font-bold text-stone-700">${pTasks.length} काम • ${agreedT} पक्के</span>
        </div>
      </div>
    `;
  });

  el.innerHTML = html + `</div>`;
}

function renderPendingPlanningTab(el, planningOnly) {
  const d = STATE.data, u = d.user;
  const list = (d.tasks || []).filter(t => t.Agreement !== 'Agreed' && t.Agreement !== 'Skipped');

  let html = `
    <div class="flex items-center justify-between mb-3">
      <div>
        <h2 class="text-lg font-extrabold text-stone-900">${tStr('pendingPlan')} (${list.length})</h2>
        <p class="text-xs text-stone-500">राय दें, सही पर पक्का करें या छोड़ें</p>
      </div>
      ${u.Edit_Access ? `<button onclick="openTaskModal()" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">${tStr('addTask')}</button>` : ''}
    </div>
  `;

  if (!list.length) {
    el.innerHTML = html + `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">अभी कोई बाकी प्लानिंग काम नहीं है।</div>`;
    return;
  }

  html += `<div class="space-y-2.5">`;
  list.forEach((t, idx) => {
    const comments = parseCommentList(t.Comments);
    const latest = comments.length ? comments[comments.length - 1] : null;

    html += `
      <div onclick="openTaskDetailModal('${t.Task_ID}')" class="bg-white border border-stone-200 hover:border-crimson/40 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-sm font-extrabold text-stone-900">${idx + 1}. ${t.Title}</div>
            <div class="text-[11px] text-stone-500 mt-0.5">${formatDateOnly(t.Due_Date) || 'तारीख तय नहीं'}</div>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-700 shrink-0">${t.Status || 'चर्चा में'}</span>
        </div>

        ${t.Notes ? `<div class="mt-2 text-xs text-stone-600 bg-ivory px-2.5 py-1.5 rounded-lg">${t.Notes}</div>` : ''}

        ${latest ? `
          <div class="mt-2 bg-stone-50 border border-stone-100 rounded-xl px-2.5 py-2 flex items-start justify-between gap-2">
            <div class="text-xs text-stone-700 min-w-0">
              <strong class="text-stone-900">${latest.author}:</strong> <span>${latest.body}</span>
            </div>
            <span class="text-[10px] text-stone-400 whitespace-nowrap shrink-0">${latest.time}</span>
          </div>
        ` : ''}

        <div class="mt-2.5 pt-2 border-t border-stone-100 flex flex-wrap items-center gap-1.5" onclick="event.stopPropagation()">
          <button onclick="confirmPlanningStage('${t.Task_ID}', 'Agreed')" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer">${tStr('goodOption')}</button>
          <button onclick="openSudharModal('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer">${tStr('needsChange')}</button>
          ${u.Edit_Access ? `<button onclick="confirmPlanningStage('${t.Task_ID}', 'Skipped')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer">${tStr('skipOption')}</button>` : ''}
          ${u.Edit_Access ? `<button onclick="openEditTaskModal('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 inline-flex items-center gap-1 cursor-pointer">${ICONS.edit}<span>${tStr('edit')}</span></button>` : ''}
        </div>
      </div>
    `;
  });

  el.innerHTML = html + `</div>`;
}

function renderApprovedPlanningTab(el, planningOnly) {
  const d = STATE.data, u = d.user;
  const list = (d.tasks || []).filter(t => t.Agreement === 'Agreed');

  let html = `
    <div class="flex items-center justify-between mb-3">
      <div>
        <h2 class="text-lg font-extrabold text-stone-900">${tStr('approvedPlan')} (${list.length})</h2>
        <p class="text-xs text-stone-500">पक्के काम — आगे किसको सौंपा गया और काम का विवरण</p>
      </div>
      <button onclick="printReport()" class="no-print px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow inline-flex items-center gap-1.5 cursor-pointer">${ICONS.printer}<span>${tStr('printReport')}</span></button>
    </div>
  `;

  if (!list.length) {
    el.innerHTML = html + `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">अभी कोई काम पक्का नहीं हुआ है।</div>`;
    return;
  }

  html += `<div class="space-y-2.5">`;
  list.forEach((t, idx) => {
    const handover = t.Assigned_To || '';
    const extraPerson = t.External_Helper || '';
    html += `
      <div onclick="openTaskDetailModal('${t.Task_ID}')" class="bg-white border border-emerald-200 rounded-2xl p-3.5 shadow-2xs cursor-pointer">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-sm font-extrabold text-stone-900">${idx + 1}. ${t.Title}</div>
            <div class="text-[11px] text-stone-500 mt-0.5">${formatDateOnly(t.Due_Date) || 'तारीख तय नहीं'}</div>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">${t.Status || 'पक्का'}</span>
        </div>

        <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-stone-700">
          <span class="inline-flex items-center gap-1 bg-ivory px-2.5 py-1 rounded-lg border border-stone-200/70">
            ${ICONS.user}<span>${handover ? handover + (extraPerson ? ' (' + extraPerson + ')' : '') : '—'}</span>
          </span>
        </div>

        ${t.Notes ? `<div class="mt-2 text-xs text-stone-700 bg-emerald-50/50 border border-emerald-100 px-2.5 py-1.5 rounded-lg">${t.Notes}</div>` : ''}

        ${u.Edit_Access ? `
          <div class="mt-2.5 pt-2 border-t border-stone-100 flex items-center gap-2" onclick="event.stopPropagation()">
            <button onclick="openExecutionModal('${t.Task_ID}')" class="px-3 py-1 rounded-lg bg-crimson text-white text-xs font-bold cursor-pointer">काम किसे दिया / विवरण</button>
          </div>
        ` : ''}
      </div>
    `;
  });

  el.innerHTML = html + `</div>`;
}

function openExecutionModal(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  if (!t) return;
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-1">काम किसे दिया / विवरण</h3>
    <p class="text-xs text-stone-500 mb-3">${t.Title}</p>
    <label class="text-xs font-bold text-stone-700 block mb-1">किसको दिया गया</label>
    <select id="exWho" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">
      <option value="">— चुनें —</option>
      ${(STATE.data.users || []).map(u => `<option value="${u.Name}" ${t.Assigned_To===u.Name?'selected':''}>${u.Name}</option>`).join('')}
    </select>
    <label class="text-xs font-bold text-stone-700 block mb-1">बाहरी व्यक्ति / संपर्क (यदि हो)</label>
    <input id="exHelper" value="${t.External_Helper || ''}" placeholder="नाम या नंबर" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" />
    <label class="text-xs font-bold text-stone-700 block mb-1">काम का विवरण / बयाना / निर्देश</label>
    <textarea id="exNotes" rows="2" placeholder="विवरण लिखें..." class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3">${t.Notes || ''}</textarea>
    <div class="flex gap-2 justify-end">
      <button onclick="closeModal()" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">रद्द करें</button>
      <button onclick="saveExecutionDetails('${taskId}')" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">सहेजें</button>
    </div>
  `);
}

function saveExecutionDetails(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  if (!t) return;
  const updated = {
    Task_ID: taskId,
    Assigned_To: document.getElementById('exWho').value,
    External_Helper: document.getElementById('exHelper').value.trim(),
    Notes: document.getElementById('exNotes').value.trim()
  };
  closeModal();
  executeServerAction({ action: 'saveTask', task: updated }, () => Object.assign(t, updated));
}

function renderProjectDrilldown(el, projectId) {
  const d = STATE.data, u = d.user;
  const p = d.projects.find(x => x.Project_ID === projectId);
  const pTasks = (d.tasks || []).filter(t => t.Project_ID === projectId && t.Agreement !== 'Skipped');

  el.innerHTML = `
    <div class="flex items-center justify-between mb-3">
      <button onclick="STATE.selectedProjectId=null;render()" class="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">${tStr('backProjects')}</button>
      ${u.Edit_Access ? `<button onclick="openTaskModal('${p.Project_ID}')" class="px-3.5 py-1.5 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">${tStr('addTask')}</button>` : ''}
    </div>

    <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">${p.Project_Name}</h2>
      <div class="mt-1 inline-flex items-center gap-1 text-xs text-stone-500">${ICONS.calendar}<span>${formatDateOnly(p.Deadline) || 'तारीख तय नहीं'}</span></div>
      ${p.Notes ? `<div class="mt-2.5 text-xs text-stone-600 bg-ivory px-3 py-2 rounded-xl">${p.Notes}</div>` : ''}
    </div>

    <div class="space-y-2.5">
      ${pTasks.length ? pTasks.map((t, i) => renderTaskItemCard(t, u, i + 1)).join('') : `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">इस प्रोजेक्ट में अभी कोई काम नहीं है।</div>`}
    </div>
  `;
}

function renderTaskItemCard(t, u, num) {
  const isAgreed = t.Agreement === 'Agreed';
  const comments = parseCommentList(t.Comments);
  const latest = comments.length ? comments[comments.length - 1] : null;
  const handoverName = t.Assigned_To || '';

  return `
    <div onclick="openTaskDetailModal('${t.Task_ID}')" class="bg-white border ${t._isNew ? 'border-crimson ring-1 ring-crimson/20' : 'border-stone-200'} hover:border-crimson/40 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm font-extrabold text-stone-900">${num}. ${t.Title}</div>
          <div class="text-[11px] text-stone-500 mt-0.5">${formatDateOnly(t.Due_Date) || 'तारीख तय नहीं'}</div>
        </div>
        ${isAgreed ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">${tStr('goodOption')}</span>` : ''}
      </div>

      <div class="mt-1.5 inline-flex items-center gap-1.5 text-xs text-stone-600 bg-ivory px-2.5 py-1 rounded-lg">
        ${ICONS.user}<span>${handoverName || '—'}</span>
      </div>

      ${t.Notes ? `<div class="mt-2 text-xs text-stone-600 px-1">${t.Notes}</div>` : ''}

      ${latest ? `
        <div class="mt-2 bg-stone-50 border border-stone-100 rounded-xl px-2.5 py-2 flex items-start justify-between gap-2">
          <div class="text-xs text-stone-700 min-w-0">
            <strong class="text-stone-900">${latest.author}:</strong> <span>${latest.body}</span>
          </div>
          <span class="text-[10px] text-stone-400 whitespace-nowrap shrink-0">${latest.time}</span>
        </div>
      ` : ''}

      <div class="mt-2.5 pt-2 border-t border-stone-100 flex flex-wrap items-center gap-1.5" onclick="event.stopPropagation()">
        ${!isAgreed ? `
          <button onclick="confirmPlanningStage('${t.Task_ID}', 'Agreed')" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer">${tStr('goodOption')}</button>
          <button onclick="openSudharModal('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer">${tStr('needsChange')}</button>
          ${u.Edit_Access ? `<button onclick="confirmPlanningStage('${t.Task_ID}', 'Skipped')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-600 hover:bg-stone-50 cursor-pointer">${tStr('skipOption')}</button>` : ''}
        ` : `
          ${u.Edit_Access ? `<button onclick="openExecutionModal('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer">काम किसे दिया</button>` : ''}
          ${u.Edit_Access ? `<button onclick="confirmPlanningStage('${t.Task_ID}', 'Proposed')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-600 cursor-pointer">वापस बाकी में</button>` : ''}
        `}
        ${u.Edit_Access ? `<button onclick="openEditTaskModal('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 inline-flex items-center gap-1 cursor-pointer">${ICONS.edit}<span>${tStr('edit')}</span></button>` : ''}
      </div>
    </div>
  `;
}

function confirmPlanningStage(taskId, nextAgreement) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const label = nextAgreement === 'Agreed' ? tStr('goodOption') : (nextAgreement === 'Skipped' ? tStr('skipOption') : 'बाकी प्लानिंग');
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-1.5">पुष्टि करें</h3>
    <p class="text-xs text-stone-600 leading-relaxed mb-4">"<strong>${t ? t.Title : taskId}</strong>" को <strong>${label}</strong> में ले जाएं?</p>
    <div class="flex gap-2 justify-end">
      <button onclick="closeModal()" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">नहीं</button>
      <button onclick="closeModal(); toggleAgreement('${taskId}', '${nextAgreement}')" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">हाँ</button>
    </div>
  `);
}

function openSudharModal(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  if (!t) return;
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-1">${tStr('needsChange')}</h3>
    <p class="text-xs text-stone-500 mb-3">${t.Title}</p>
    <input id="sudharInp" placeholder="क्या सुधार करना है, अपनी राय लिखें..." class="w-full px-3 py-2.5 text-sm border border-stone-200 rounded-xl mb-3 focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') saveSudharRaay('${taskId}')" />
    <div class="flex gap-2 justify-end">
      <button onclick="closeModal()" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">रद्द करें</button>
      <button onclick="saveSudharRaay('${taskId}')" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">${tStr('post')}</button>
    </div>
  `);
  setTimeout(() => { const el = document.getElementById('sudharInp'); if (el) el.focus(); }, 50);
}

function saveSudharRaay(taskId) {
  const inp = document.getElementById('sudharInp');
  const text = (inp && inp.value || '').trim();
  if (!text) return;
  closeModal();
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const first = (STATE.data.user.Name || 'सदस्य').split(' ')[0];
  const stamp = formatShortCommentDateTime();
  const entry = `[${first} @ ${stamp}]: ${text}`;
  executeServerAction(
    { action: 'addTaskComment', taskId, commentText: text },
    () => { t.Comments = t.Comments ? `${t.Comments} | ${entry}` : entry; }
  );
}

// TASK DETAIL MODAL WITH STAGE, COMMENTS & STATUS UPDATE (Only Admin before Approved; anyone once Agreed)
function openTaskDetailModal(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  if (!t) return;
  const u = STATE.data.user;
  const admin = isAdminUser(u);
  const isApproved = t.Agreement === 'Agreed';
  const canUpdateStage = admin || isApproved;
  const currentStage = t.Status || (isApproved ? 'In Progress' : 'Pending');
  const stageLabel = isApproved ? 'पक्की प्लानिंग' : (t.Agreement === 'Skipped' ? 'छोड़ा गया' : 'बाकी प्लानिंग');

  const comments = parseCommentList(t.Comments);
  const commentsHtml = comments.length
    ? [...comments].reverse().map(c => {
        const init = c.author.charAt(0).toUpperCase() || 'स';
        return `
          <div class="flex items-start justify-between gap-2 bg-stone-50 border border-stone-100 rounded-xl p-2.5">
            <div class="flex items-start gap-2 min-w-0">
              <span class="w-6 h-6 rounded-full bg-crimsonSoft text-crimson text-xs font-extrabold flex items-center justify-center shrink-0">${init}</span>
              <div class="text-xs min-w-0">
                <div class="font-bold text-stone-900">${c.author}</div>
                <div class="text-stone-700 mt-0.5">${c.body}</div>
              </div>
            </div>
            <span class="text-[10px] text-stone-400 whitespace-nowrap shrink-0">${c.time}</span>
          </div>
        `;
      }).join('')
    : `<div class="text-xs text-stone-400 py-2">अभी कोई राय नहीं है।</div>`;

  showModal(`
    <div class="flex items-center justify-between gap-2 mb-2">
      <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isApproved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">चरण: ${stageLabel}</span>
      <span class="text-xs font-semibold text-stone-500">${formatDateOnly(t.Due_Date) || 'तारीख तय नहीं'}</span>
    </div>

    <h3 class="text-base font-extrabold text-stone-900 mb-1">${t.Title}</h3>
    ${t.Assigned_To ? `<div class="text-xs text-stone-600 mb-2">ज़िम्मेदार: <strong>${t.Assigned_To}</strong> ${t.External_Helper ? '• ' + t.External_Helper : ''}</div>` : ''}
    ${t.Notes ? `<div class="text-xs bg-ivory border border-stone-200/70 rounded-xl p-2.5 text-stone-700 mb-3">${t.Notes}</div>` : ''}

    <div class="bg-stone-50 border border-stone-200/80 rounded-xl p-2.5 mb-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-stone-700">स्थिति (Status)</span>
        <select id="stageSelect_${t.Task_ID}" ${canUpdateStage ? '' : 'disabled'} onchange="confirmTaskStatusUpdate('${t.Task_ID}', this.value)" class="px-2.5 py-1 text-xs font-bold border border-stone-200 rounded-lg bg-white ${canUpdateStage ? 'cursor-pointer' : 'opacity-60'}">
          <option value="Pending" ${currentStage==='Pending'?'selected':''}>बाकी</option>
          <option value="In Progress" ${currentStage==='In Progress'?'selected':''}>चल रहा है</option>
          <option value="Done" ${currentStage==='Done'?'selected':''}>पूरा हुआ</option>
        </select>
      </div>
      ${!canUpdateStage ? `<div class="text-[11px] text-stone-500 mt-1">पक्का होने से पहले स्थिति केवल Admin या सभी की सहमति के बाद बदली जा सकती है।</div>` : ''}
    </div>

    <div class="text-xs font-bold text-stone-700 mb-1.5">परिवार की राय (${comments.length})</div>
    <div class="space-y-2 max-h-44 overflow-y-auto no-scrollbar mb-3">${commentsHtml}</div>

    <div class="flex gap-1.5 mb-3">
      <input id="modalCmt_${t.Task_ID}" placeholder="अपनी राय लिखें..." class="flex-1 px-3 py-2 text-xs border border-stone-200 rounded-xl focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') submitModalComment('${t.Task_ID}')" />
      <button onclick="submitModalComment('${t.Task_ID}')" class="px-3.5 py-2 rounded-xl bg-stone-800 text-white text-xs font-bold cursor-pointer">${tStr('post')}</button>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
      ${!isApproved ? `
        <div class="flex gap-1.5">
          <button onclick="closeModal(); confirmPlanningStage('${t.Task_ID}', 'Agreed')" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer">${tStr('goodOption')}</button>
          <button onclick="closeModal(); openSudharModal('${t.Task_ID}')" class="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold cursor-pointer">${tStr('needsChange')}</button>
        </div>
      ` : `<div></div>`}
      <button onclick="closeModal()" class="px-3.5 py-1.5 rounded-xl border border-stone-200 text-xs font-semibold text-stone-700 cursor-pointer">बंद करें</button>
    </div>
  `);
}

function confirmTaskStatusUpdate(taskId, nextStatus) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  if (!t) return;
  const prevStatus = t.Status || 'Pending';
  const labelMap = { Pending: 'बाकी', 'In Progress': 'चल रहा है', Done: 'पूरा हुआ' };
  const nextLabel = labelMap[nextStatus] || nextStatus;

  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-1.5">स्थिति बदलने की पुष्टि</h3>
    <p class="text-xs text-stone-600 leading-relaxed mb-4">"<strong>${t.Title}</strong>" की स्थिति <strong>${nextLabel}</strong> करें?</p>
    <div class="flex gap-2 justify-end">
      <button onclick="closeModal(); openTaskDetailModal('${taskId}')" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">नहीं</button>
      <button onclick="closeModal(); applyTaskStatusChange('${taskId}', '${nextStatus}')" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">हाँ</button>
    </div>
  `);
}

function applyTaskStatusChange(taskId, nextStatus) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  if (!t) return;
  executeServerAction(
    { action: 'saveTask', task: { Task_ID: taskId, Status: nextStatus } },
    () => { t.Status = nextStatus; }
  );
  openTaskDetailModal(taskId);
}

function submitModalComment(taskId) {
  const inp = document.getElementById('modalCmt_' + taskId);
  const text = (inp && inp.value || '').trim();
  if (!text) return;
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const first = (STATE.data.user.Name || 'सदस्य').split(' ')[0];
  const stamp = formatShortCommentDateTime();
  const entry = `[${first} @ ${stamp}]: ${text}`;
  executeServerAction(
    { action: 'addTaskComment', taskId, commentText: text },
    () => { t.Comments = t.Comments ? `${t.Comments} | ${entry}` : entry; }
  );
  openTaskDetailModal(taskId);
}

function renderDateTimelineTab(el) {
  const d = STATE.data, u = d.user;
  const sorted = [...(d.tasks || [])]
    .filter(t => t.Agreement !== 'Skipped')
    .sort((a, b) => {
      if (a._isNew && !b._isNew) return -1;
      if (!a._isNew && b._isNew) return 1;
      return String(a.Due_Date || '9999-12-31').localeCompare(String(b.Due_Date || '9999-12-31'));
    });

  let html = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">${tStr('byDate')}</h2>
      ${u.Edit_Access ? `<button onclick="openTaskModal()" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow-sm cursor-pointer">${tStr('addTask')}</button>` : ''}
    </div>
  `;

  const grouped = {};
  sorted.forEach(t => {
    const dt = t._isNew ? 'अभी जोड़ा गया' : (formatDateOnly(t.Due_Date) || 'तारीख तय नहीं');
    if (!grouped[dt]) grouped[dt] = [];
    grouped[dt].push(t);
  });

  Object.keys(grouped).forEach(dt => {
    html += `<div class="mb-4">
      <div class="sticky top-14 z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-goldSoft text-gold text-xs font-extrabold border border-gold/20 mb-2">${ICONS.calendar}<span>${dt}</span></div>
      <div class="space-y-2">${grouped[dt].map((t, idx) => {
        const isAgreed = t.Agreement === 'Agreed';
        return `
          <div onclick="openTaskDetailModal('${t.Task_ID}')" class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs flex items-center justify-between gap-2 cursor-pointer">
            <div class="min-w-0">
              <div class="text-sm font-bold text-stone-900 truncate">${idx + 1}. ${t.Title}</div>
              ${t.Notes ? `<div class="text-xs text-stone-500 mt-0.5 truncate">${t.Notes}</div>` : ''}
              ${isAgreed && t.Assigned_To ? `<div class="text-[11px] text-emerald-700 font-semibold mt-0.5">${t.Assigned_To}</div>` : ''}
            </div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${isAgreed ? 'bg-emerald-100 text-emerald-800' : 'bg-red-50 text-red-700'}">${isAgreed ? tStr('goodOption') : tStr('pendingPlan')}</span>
          </div>
        `;
      }).join('')}</div>
    </div>`;
  });

  el.innerHTML = html;
}

function parseCommentList(commentsStr) {
  if (!commentsStr) return [];
  return String(commentsStr).split('|').map(s => s.trim()).filter(Boolean).map(part => {
    const m1 = part.match(/^\[([^\]]+)\s*@\s*([^\]]+)\]:\s*(.*)$/);
    if (m1) return { author: m1[1].trim(), time: m1[2].trim(), body: m1[3].trim() };
    const m2 = part.match(/^\[([^\]]+)\]:\s*(.*)$/);
    if (m2) return { author: m2[1].trim(), time: formatShortCommentDateTime(), body: m2[2].trim() };
    return { author: 'सदस्य', time: formatShortCommentDateTime(), body: part };
  });
}

function renderInvitesTab(el) {
  const d = STATE.data, u = d.user;
  const delivered = (d.invitations || []).filter(i => i.Status === 'Delivered').length;
  const total = (d.invitations || []).length;

  let html = `
    <div class="flex items-center justify-between mb-3">
      <div>
        <h2 class="text-lg font-extrabold text-stone-900">${tStr('invites')}</h2>
        <p class="text-xs text-stone-500">${delivered} / ${total} कार्ड दिए गए</p>
      </div>
      ${u.Edit_Access ? `<button onclick="openAddInviteModal()" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">+ अतिथि</button>` : ''}
    </div>

    <div class="no-scrollbar flex gap-1.5 overflow-x-auto pb-2 mb-2.5">
      ${['ALL', 'Center', 'North', 'West', 'East', 'South', 'Outstation'].map(dir => `<button onclick="STATE.dirFilter='${dir}';render()" class="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${STATE.dirFilter===dir?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">${dir==='ALL'?'सभी':dir}</button>`).join('')}
    </div>
  `;

  const list = STATE.dirFilter === 'ALL' ? (d.invitations || []) : (d.invitations || []).filter(i => i.Direction === STATE.dirFilter);

  html += `<div class="bg-white border border-stone-200 rounded-2xl divide-y divide-stone-100 shadow-2xs overflow-hidden">`;
  list.forEach((i, idx) => {
    const ok = i.Status === 'Delivered';
    html += `
      <div class="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-ivory/70">
        <input type="checkbox" ${ok ? 'checked' : ''} ${u.Edit_Access ? '' : 'disabled'} onchange="onInviteCheckboxToggle('${i.Invite_ID}', this.checked)" class="w-4 h-4 accent-[#881337] rounded cursor-pointer shrink-0" />
        <div onclick="openGuestDetailModal('${i.Invite_ID}')" class="flex-1 min-w-0 cursor-pointer">
          <div class="text-sm font-bold text-stone-900 truncate">${idx + 1}. ${i.Guest_Name} <span class="text-xs font-normal text-stone-400">(${i.Cards})</span></div>
        </div>
        <span onclick="openGuestDetailModal('${i.Invite_ID}')" class="text-[11px] font-bold cursor-pointer shrink-0 ${ok ? 'text-emerald-700' : 'text-stone-400'}">${ok ? 'दिया गया' : 'बाकी'}</span>
      </div>
    `;
  });
  el.innerHTML = html + `</div>`;
}

function onInviteCheckboxToggle(inviteId, checked) {
  const inv = STATE.data.invitations.find(x => x.Invite_ID === inviteId);
  if (!inv) return;
  const nextStatus = checked ? 'Delivered' : 'Pending';
  const actionLabel = checked ? 'दिया गया' : 'बाकी';
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-1.5">पुष्टि करें</h3>
    <p class="text-xs text-stone-600 leading-relaxed mb-4">"<strong>${inv.Guest_Name}</strong>" का कार्ड <strong>${actionLabel}</strong> करें?</p>
    <div class="flex gap-2 justify-end">
      <button onclick="closeModal(); render()" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">नहीं</button>
      <button onclick="closeModal(); toggleInvite('${inviteId}', '${nextStatus}')" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">हाँ</button>
    </div>
  `);
}

function openGuestDetailModal(inviteId) {
  const i = STATE.data.invitations.find(x => x.Invite_ID === inviteId);
  if (!i) return;
  const ok = i.Status === 'Delivered';
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-2">${i.Guest_Name}</h3>
    <div class="space-y-1.5 text-xs text-stone-700 mb-4">
      <div><strong>कार्ड:</strong> ${i.Cards}</div>
      <div><strong>स्थान:</strong> ${i.Area || '—'} (${i.Direction || '—'})</div>
      <div><strong>स्थिति:</strong> ${ok ? 'दिया गया' : 'बाकी'}</div>
      ${ok ? `<div><strong>किसने दिया:</strong> ${i.Given_By || '—'}</div><div><strong>समय:</strong> ${formatDateTimeAmPm(i.Given_At)}</div>` : ''}
    </div>
    <div class="flex justify-end">
      <button onclick="closeModal()" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">बंद करें</button>
    </div>
  `);
}

function renderFinanceTab(el) {
  const list = STATE.data.money || [];
  el.innerHTML = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">${tStr('moneyLedger')} (${list.length})</h2>
      <button onclick="openMoneyModal('PRJ-01')" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">+ एंट्री</button>
    </div>
    <div class="space-y-2.5">${list.map(m => `<div class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs"><div class="flex items-center justify-between font-bold text-sm"><span>${m.Vendor}</span><span class="text-emerald-700">${inr(m.Amount)}</span></div><div class="text-xs text-stone-500 mt-1">${m.Type} (${m.Mode}) • ${formatDateOnly(m.Date)} • ${m.Paid_By}</div>${m.Receipt_URL ? `<a href="${m.Receipt_URL}" target="_blank" class="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-crimson">${ICONS.receipt}<span>रसीद</span></a>` : ''}</div>`).join('')}</div>
  `;
}

function renderUsersTab(el) {
  const users = STATE.data.users || [];
  el.innerHTML = `
    <div class="mb-3"><h2 class="text-lg font-extrabold text-stone-900">${tStr('usersAccess')}</h2></div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">${users.map(u => `
      <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-sm font-bold text-stone-900 truncate">${u.Name}</div>
            <div class="text-xs text-stone-500 truncate">${u.Email}</div>
          </div>
          <select id="st_${u.Email}" class="px-2 py-1 text-xs border border-stone-200 rounded-lg bg-ivory">
            <option ${u.Status==='Approved'?'selected':''}>Approved</option>
            <option ${u.Status==='Pending'?'selected':''}>Pending</option>
            <option ${u.Status==='Blocked'?'selected':''}>Blocked</option>
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-3.5 my-3 text-xs text-stone-700">
          <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="fa_${u.Email}" ${u.Finance_Access?'checked':''}/> हिसाब</label>
          <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="ea_${u.Email}" ${u.Edit_Access?'checked':''}/> बदलाव</label>
          <label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="pa_${u.Email}" ${u.Planning_Access?'checked':''}/> केवल प्लानिंग</label>
        </div>
        <button onclick="saveUser('${u.Email}')" class="px-3.5 py-1.5 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">सहेजें</button>
      </div>
    `).join('')}</div>
  `;
}

function renderLogsTab(el) {
  const u = STATE.data.user;
  const allLogs = STATE.data.logs || [];
  const myName = String(u.Name || '').toLowerCase();
  const myEmail = String(u.Email || '').toLowerCase();

  let filtered = allLogs.filter(l => {
    if (STATE.logScope === 'MINE') {
      const lu = String(l.User || '').toLowerCase();
      return lu === myName || lu === myEmail;
    }
    if (STATE.logUserFilter !== 'ALL' && String(l.User || '') !== STATE.logUserFilter) return false;
    if (STATE.logDateFilter) {
      const dStr = String(l.Timestamp || '');
      const isoMatch = dStr.slice(0, 10) === STATE.logDateFilter;
      const fmtMatch = formatDateOnly(dStr) === formatDateOnly(STATE.logDateFilter);
      if (!isoMatch && !fmtMatch) return false;
    }
    return true;
  });

  const uniqueUsers = [...new Set(allLogs.map(x => x.User).filter(Boolean))];

  el.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">${tStr('activityLog')}</h2>
      <div class="flex gap-1.5">
        <button onclick="STATE.logScope='MINE';render()" class="px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${STATE.logScope==='MINE'?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">${tStr('onlyMine')}</button>
        <button onclick="STATE.logScope='ALL';render()" class="px-3 py-1 rounded-full text-xs font-bold cursor-pointer ${STATE.logScope==='ALL'?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">${tStr('allUsers')}</button>
      </div>
    </div>

    ${STATE.logScope === 'ALL' ? `
      <div class="flex flex-wrap items-center gap-2 mb-3 bg-white border border-stone-200 rounded-2xl p-2.5">
        <select onchange="STATE.logUserFilter=this.value;render()" class="px-2.5 py-1.5 text-xs border border-stone-200 rounded-xl bg-ivory">
          <option value="ALL">सभी सदस्य</option>
          ${uniqueUsers.map(name => `<option value="${name}" ${STATE.logUserFilter===name?'selected':''}>${name}</option>`).join('')}
        </select>
        <input type="date" value="${STATE.logDateFilter}" onchange="STATE.logDateFilter=this.value;render()" class="px-2.5 py-1.5 text-xs border border-stone-200 rounded-xl bg-ivory" />
        ${STATE.logDateFilter ? `<button onclick="STATE.logDateFilter='';render()" class="text-xs font-bold text-crimson cursor-pointer">साफ़ करें</button>` : ''}
      </div>
    ` : ''}

    <div class="space-y-2">
      ${filtered.length ? filtered.map(l => `
        <div class="bg-white border border-stone-200 rounded-2xl p-3 text-xs">
          <div class="flex justify-between text-stone-400"><strong>${l.User}</strong><span>${formatDateTimeAmPm(l.Timestamp)}</span></div>
          <div class="text-stone-800 mt-1">${l.Details}</div>
        </div>
      `).join('') : `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">कोई गतिविधि नहीं मिली।</div>`}
    </div>
  `;
}

function submitComment(taskId) {
  const inp = document.getElementById('cmt_' + taskId);
  const text = (inp.value || '').trim();
  if (!text) return;
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const first = (STATE.data.user.Name || 'सदस्य').split(' ')[0];
  const stamp = formatShortCommentDateTime();
  const entry = `[${first} @ ${stamp}]: ${text}`;
  executeServerAction({ action: 'addTaskComment', taskId, commentText: text }, () => { t.Comments = t.Comments ? `${t.Comments} | ${entry}` : entry; });
}
function toggleAgreement(taskId, agreement) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  executeServerAction({ action: 'toggleTaskAgreement', taskId, agreement }, () => { t.Agreement = agreement; });
}
function savePrjNotes(projectId) {
  const notes = document.getElementById('notesBox').value;
  const p = STATE.data.projects.find(x => x.Project_ID === projectId);
  executeServerAction({ action: 'saveProjectNotes', projectId, notes }, () => { p.Notes = notes; });
}
function toggleInvite(inviteId, status) {
  const inv = STATE.data.invitations.find(x => x.Invite_ID === inviteId);
  executeServerAction({ action: 'toggleInvite', inviteId, status }, () => { inv.Status = status; inv.Given_By = STATE.data.user.Name; inv.Given_At = new Date().toISOString(); });
}
function openTaskModal(defaultPrj = 'PRJ-01') {
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-3">${tStr('addTask')}</h3>
    <select id="mPrj" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${(STATE.data.projects || []).map(p => `<option value="${p.Project_ID}" ${p.Project_ID===defaultPrj?'selected':''}>${p.Project_Name}</option>`).join('')}</select>
    <input id="mTitle" placeholder="काम का नाम" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" />
    <input id="mDate" type="date" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" />
    <textarea id="mNotes" rows="2" placeholder="विवरण (वैकल्पिक)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3"></textarea>
    <button onclick="submitTask()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">सहेजें</button>
  `);
}
function submitTask() {
  const task = {
    Project_ID: document.getElementById('mPrj').value,
    Title: document.getElementById('mTitle').value.trim(),
    Assigned_To: '',
    External_Helper: '',
    Due_Date: document.getElementById('mDate').value,
    Notes: document.getElementById('mNotes').value.trim(),
    Agreement: 'Proposed'
  };
  if (!task.Title) return;
  closeModal();
  executeServerAction({ action: 'saveTask', task }, () => STATE.data.tasks.unshift({ ...task, Task_ID: 'NEW_' + Date.now(), Status: 'Pending', Comments: '', _isNew: true }));
}
function openEditTaskModal(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-3">${tStr('edit')}</h3>
    <input id="eT" value="${t.Title}" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" />
    <input id="eD" type="date" value="${String(t.Due_Date || '').slice(0, 10)}" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" />
    <textarea id="eN" rows="2" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3">${t.Notes || ''}</textarea>
    <button onclick="submitEditTask('${taskId}')" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">सहेजें</button>
  `);
}
function submitEditTask(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const task = { Task_ID: taskId, Title: document.getElementById('eT').value.trim(), Due_Date: document.getElementById('eD').value, Notes: document.getElementById('eN').value.trim() };
  closeModal();
  executeServerAction({ action: 'saveTask', task }, () => Object.assign(t, task));
}
function openNewProjectModal() {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">${tStr('newProject')}</h3><input id="pN" placeholder="प्रोजेक्ट का नाम" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pD" type="date" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="submitNewProject()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">बनाएं</button>`);
}
function submitNewProject() {
  const project = { Project_Name: document.getElementById('pN').value.trim(), Deadline: document.getElementById('pD').value, Budget: 0, Deal: 0 };
  if (!project.Project_Name) return;
  closeModal();
  executeServerAction({ action: 'createProject', project }, () => STATE.data.projects.unshift({ Project_ID: 'PRJ-NEW', ...project }));
}
function openMoneyModal(pid) {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">नई एंट्री</h3><select id="mPrj" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.projects.map(p => `<option value="${p.Project_ID}" ${p.Project_ID===pid?'selected':''}>${p.Project_Name}</option>`).join('')}</select><select id="mType" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option value="Paid">भुगतान किया</option><option value="Deal">डील तय</option></select><input id="mVen" placeholder="नाम" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="mAmt" type="number" placeholder="रकम (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="mMod" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option>UPI</option><option>Cash</option><option>Bank Transfer</option></select><input id="mFile" type="file" accept="image/*,application/pdf" class="w-full text-xs mb-3" /><button onclick="submitMoney()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">सहेजें</button>`);
}
function submitMoney() {
  const f = document.getElementById('mFile').files[0];
  const entry = { Project_ID: document.getElementById('mPrj').value, Type: document.getElementById('mType').value, Vendor: document.getElementById('mVen').value.trim(), Amount: Number(document.getElementById('mAmt').value || 0), Mode: document.getElementById('mMod').value };
  if (!entry.Vendor || !entry.Amount) return;
  if (f) {
    setGlobalLoading(true, 'रसीद अपलोड हो रही है...');
    const r = new FileReader();
    r.onload = e => { entry.receiptBase64 = e.target.result; entry.receiptMimeType = f.type; closeModal(); executeServerAction({ action: 'saveMoney', entry }, null); setGlobalLoading(false); };
    r.readAsDataURL(f);
  } else { closeModal(); executeServerAction({ action: 'saveMoney', entry }, () => STATE.data.money.unshift({ ...entry, Date: new Date().toISOString(), Paid_By: STATE.data.user.Name })); }
}
function openAddInviteModal() {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">नए अतिथि जोड़ें</h3><input id="iN" placeholder="अतिथि का नाम" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="iA" placeholder="गाँव / शहर" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="iD" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option>Center</option><option>North</option><option>West</option><option>East</option><option>South</option><option>Outstation</option></select><input id="iC" type="number" value="1" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="submitInvite()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">जोड़ें</button>`);
}
function submitInvite() {
  const invite = { Guest_Name: document.getElementById('iN').value.trim(), Area: document.getElementById('iA').value.trim(), Direction: document.getElementById('iD').value, Cards: Number(document.getElementById('iC').value || 1) };
  if (!invite.Guest_Name) return;
  closeModal();
  executeServerAction({ action: 'addInvite', invite }, () => STATE.data.invitations.unshift({ ...invite, Invite_ID: 'NEW_' + Date.now(), Status: 'Pending' }));
}
function saveUser(email) {
  const target = {
    Email: email,
    Status: document.getElementById('st_' + email).value,
    Finance_Access: document.getElementById('fa_' + email).checked,
    Edit_Access: document.getElementById('ea_' + email).checked,
    Planning_Access: document.getElementById('pa_' + email).checked
  };
  executeServerAction({ action: 'updateUser', target }, () => {
    const u = STATE.data.users.find(x => x.Email === email);
    if (u) Object.assign(u, target);
  });
}
function openPinSetup() {
  closeAllMenus();
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">${tStr('setPin')}</h3><input id="pBox" maxlength="4" inputmode="numeric" placeholder="4 अंक" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="savePin()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">सहेजें</button>`);
}
function savePin() {
  const pin = document.getElementById('pBox').value.trim();
  closeModal();
  executeServerAction({ action: 'updatePin', pin }, () => { STATE.data.user.PIN = pin; });
}
function printReport() { closeAllMenus(); window.print(); }

function backupNow() {
  closeAllMenus();
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-2">ड्राइव बैकअप पुष्टि</h3>
    <p class="text-xs text-stone-600 leading-relaxed mb-4">क्या आप अभी Google Drive के Backup फ़ोल्डर में शीट की नई बैकअप कॉपी बनाना चाहते हैं?</p>
    <div class="flex gap-2 justify-end">
      <button onclick="closeModal()" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">नहीं</button>
      <button onclick="confirmBackupNow()" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">हाँ</button>
    </div>
  `);
}

async function confirmBackupNow() {
  if (STATE.busy) return;
  closeModal();
  STATE.busy = true;
  setGlobalLoading(true, 'ड्राइव बैकअप बन रहा है...');
  try {
    const r = await api({ action: 'backupNow' });
    setGlobalLoading(false);
    STATE.busy = false;
    alert(r.status === 'ok' ? 'बैकअप सहेजा गया: ' + r.result.name : r.message);
  } catch (e) {
    setGlobalLoading(false);
    STATE.busy = false;
    alert('बैकअप विफल रहा। पुनः प्रयास करें।');
  }
}

function showModal(h) { document.getElementById('modalContent').innerHTML = h; document.getElementById('modal').classList.remove('hidden'); }
function closeModal() { document.getElementById('modal').classList.add('hidden'); }
