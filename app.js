const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby7CvtOC7Ho2nGxwmnZiaXUkHBQ3BaSWcfSyAkimXYZaf8vj8E8auzBbdfZhul7v2UO/exec';
const VERIFIED_CLIENT_ID = '31856310794-bs4ujmvpgbgkqmmvmruulodvlh4g10e3.apps.googleusercontent.com';

const CACHE_KEY = 'vivah_v16_cache';
const QUEUE_KEY = 'vivah_v16_queue';
const TOKEN_KEY = 'vivah_v16_token';
const SESSION_KEY = 'vivah_v16_session';

let STATE = {
  idToken: localStorage.getItem(TOKEN_KEY) || '',
  sessionUser: JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'),
  data: null,
  nav: 'projects',
  selectedProjectId: null,
  personFilter: 'ALL',
  dirFilter: 'ALL',
  commentSort: 'NEWEST',
  lang: localStorage.getItem('vivah_lang_pref') || 'HI',
  scale: parseFloat(localStorage.getItem('vivah_scale') || '1'),
  chat: [],
  busy: false
};

document.documentElement.style.setProperty('--scale', STATE.scale);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.unregister())).catch(() => {});
}

window.addEventListener('online', () => { updateSyncBadge(); syncOfflineQueue(); });
window.addEventListener('offline', () => updateSyncBadge());

function setGlobalLoading(show, text = 'लोड हो रहा है...') {
  document.getElementById('globalLoaderText').innerText = text;
  document.getElementById('globalLoader').classList.toggle('hidden', !show);
}

// Silent background sync: updates badge subtly without jarring full-page spinners
function setSyncingState(isSyncing) {
  const b = document.getElementById('syncBadge');
  const r = document.getElementById('refreshBtn');
  if (isSyncing) {
    if (r) { r.disabled = true; r.innerHTML = `<span class="spinner-sm"></span>`; }
  } else {
    if (r) { r.disabled = false; r.innerHTML = ICONS.refresh; }
    updateSyncBadge();
  }
}

function formatDateOnly(val) {
  if (!val) return 'TBD';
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
    if (typeof loadLocalChatHistory === 'function') STATE.chat = loadLocalChatHistory();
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
    if (typeof loadLocalChatHistory === 'function') STATE.chat = loadLocalChatHistory();
    bootUI(checkPin);
  } catch (e) {
    setGlobalLoading(false);
    setSyncingState(false);
    STATE.busy = false;
    if (!STATE.data) initGoogleButton();
  }
}

function bootUI(checkPin) {
  const u = STATE.data.user;
  const isAdmin = String(u.Role || '').toLowerCase() === 'admin';
  const planningOnly = Boolean(u.Planning_Access) && !isAdmin;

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

  if (planningOnly) STATE.nav = 'planning';

  document.getElementById('leftDrawer').classList.toggle('hidden', planningOnly);
  document.querySelectorAll('nav.md\\:hidden').forEach(n => n.classList.toggle('hidden', planningOnly));

  document.getElementById('navFinanceDrawer').classList.toggle('hidden', !u.Finance_Access);
  document.getElementById('navUsersDrawer').classList.toggle('hidden', !isAdmin);
  document.getElementById('navBackupDrawer').classList.toggle('hidden', !isAdmin);

  const menuBtn = document.querySelector('header button[onclick*="toggleDrawer"]');
  if (menuBtn) menuBtn.classList.toggle('hidden', planningOnly);

  if (typeof applyStaticTranslations === 'function') applyStaticTranslations();
  if (typeof updateUnreadBadges === 'function') updateUnreadBadges();
  updateSyncBadge();
  render();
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

// Instant 0ms local UI update + silent background save
function executeServerAction(payload, optimistic) {
  if (optimistic) optimistic();
  localStorage.setItem(CACHE_KEY, JSON.stringify(STATE.data));
  render();

  if (!navigator.onLine) {
    const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    q.push(payload);
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
    updateSyncBadge();
    return;
  }

  api(payload).then(r => {
    if (r.status !== 'ok') alert(r.message || 'सिंक त्रुटि');
  }).catch(() => {});
}

async function syncOfflineQueue() {
  const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  if (!q.length || !navigator.onLine) return;
  const r = await api({ action: 'batchSync', queue: q });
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
function openPlanningPage() { openNav('planning'); }

function inr(n) { return (n === null || n === undefined) ? '—' : '₹' + Number(n).toLocaleString('en-IN'); }

function agreementBadge(ag) {
  const val = ag || 'Proposed';
  if (val === 'Agreed') return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">${ICONS.checkCircle}<span>${tStr('agree')}</span></span>`;
  if (val === 'Disagreed' || val === 'Needs_Change') return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">${tStr('disagree')}</span>`;
  return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">${val}</span>`;
}

function render() {
  const el = document.getElementById('mainView');
  if (!STATE.data) return;
  highlightNav();

  const u = STATE.data.user;
  const isAdmin = String(u.Role || '').toLowerCase() === 'admin';
  const planningOnly = Boolean(u.Planning_Access) && !isAdmin;

  if (STATE.nav === 'planning' || planningOnly) {
    return renderPlanningPage(el, planningOnly);
  }

  if (STATE.selectedProjectId) return renderProjectDrilldown(el, STATE.selectedProjectId);
  switch (STATE.nav) {
    case 'projects': renderProjectsTab(el); break;
    case 'timeline': renderDateTimelineTab(el); break;
    case 'agreed': renderAgreedScheduleTab(el); break;
    case 'group': renderGroupChatTab(el); break;
    case 'invites': renderInvitesTab(el); break;
    case 'ai': renderAiTab(el); break;
    case 'finance': renderFinanceTab(el); break;
    case 'users': renderUsersTab(el); break;
    case 'logs': renderLogsTab(el); break;
    default: renderProjectsTab(el);
  }
}

function renderPlanningPage(el, lockedPlanningUser) {
  const d = STATE.data, u = d.user;
  const shareUrl = `${window.location.origin}/planning`;

  let html = `
    <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-extrabold text-stone-900">परिवार प्लानिंग</h2>
        <p class="text-xs text-stone-500">प्रोजेक्ट, तारीख, राय और सहमति निर्णय</p>
      </div>
      ${!lockedPlanningUser ? `
        <div class="flex items-center gap-2">
          <button onclick="navigator.clipboard && navigator.clipboard.writeText('${shareUrl}')" class="px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50 cursor-pointer">${shareUrl}</button>
          <button onclick="openNav('projects')" class="px-3 py-1.5 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">मुख्य पैनल</button>
        </div>
      ` : ''}
    </div>
  `;

  if (STATE.selectedProjectId) {
    const p = d.projects.find(x => x.Project_ID === STATE.selectedProjectId);
    const pTasks = d.tasks.filter(t => t.Project_ID === STATE.selectedProjectId);
    html += `
      <div class="flex items-center justify-between mb-3">
        ${!lockedPlanningUser ? `<button onclick="STATE.selectedProjectId=null;render()" class="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">${tStr('backProjects')}</button>` : `<div></div>`}
        ${u.Edit_Access ? `<button onclick="openTaskModal('${p.Project_ID}')" class="px-3.5 py-1.5 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">${tStr('addTask')}</button>` : ''}
      </div>
      <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs mb-3">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-bold text-crimson uppercase">${p.Project_ID}</span>
          <span class="inline-flex items-center gap-1 text-xs font-semibold text-stone-500">${ICONS.calendar}<span>${formatDateOnly(p.Deadline)}</span></span>
        </div>
        <h3 class="text-lg font-extrabold text-stone-900 mt-1">${p.Project_Name}</h3>
      </div>
      <div class="space-y-2.5">${pTasks.map(t => renderCollaborativeTaskCard(t, u)).join('')}</div>
    `;
    el.innerHTML = html;
    return;
  }

  html += `<div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">`;
  d.projects.forEach(p => {
    const pTasks = d.tasks.filter(t => t.Project_ID === p.Project_ID);
    html += `
      <div onclick="STATE.selectedProjectId='${p.Project_ID}';render()" class="bg-white border border-stone-200 hover:border-crimson/50 rounded-2xl p-4 shadow-2xs cursor-pointer transition">
        <div class="flex items-center justify-between gap-2 mb-1.5">
          <span class="px-2 py-0.5 rounded-md bg-crimsonSoft text-crimson text-[11px] font-extrabold">${p.Project_ID}</span>
          <span class="px-2.5 py-0.5 rounded-full bg-goldSoft text-gold text-[11px] font-bold">${pTasks.length} काम</span>
        </div>
        <div class="text-base font-extrabold text-stone-900">${p.Project_Name}</div>
        <div class="mt-2 inline-flex items-center gap-1 text-xs text-stone-500">${ICONS.calendar}<span>${formatDateOnly(p.Deadline)}</span></div>
      </div>
    `;
  });
  el.innerHTML = html + `</div>`;
}

function renderProjectsTab(el) {
  const d = STATE.data, u = d.user;
  const isAdmin = String(u.Role || '').toLowerCase() === 'admin';
  let html = `
    <div class="flex items-center justify-between mb-4">
      <div>
        <h2 class="text-xl font-extrabold text-stone-900">${tStr('weddingProjects')}</h2>
        <p class="text-xs text-stone-500">${tStr('projectsSub')}</p>
      </div>
      <div class="flex items-center gap-2">
        ${isAdmin ? `<button onclick="openPlanningPage()" class="px-3.5 py-2 rounded-xl border border-stone-200 bg-white text-crimson text-xs font-bold hover:bg-crimsonSoft cursor-pointer">प्लानिंग लिंक</button>` : ''}
        ${isAdmin ? `<button onclick="openNewProjectModal()" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow-sm hover:opacity-95 cursor-pointer">${tStr('newProject')}</button>` : ''}
      </div>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
  `;

  d.projects.forEach(p => {
    const pTasks = d.tasks.filter(t => t.Project_ID === p.Project_ID);
    const totalT = pTasks.length;
    const agreedT = pTasks.filter(t => t.Agreement === 'Agreed').length;

    html += `
      <div onclick="STATE.selectedProjectId='${p.Project_ID}';render()" class="bg-white border border-stone-200 hover:border-crimson/50 rounded-2xl p-4 shadow-2xs cursor-pointer transition flex flex-col justify-between gap-2.5">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2 py-0.5 rounded-md bg-crimsonSoft text-crimson text-[11px] font-extrabold">${p.Project_ID}</span>
          <span class="px-2.5 py-0.5 rounded-full bg-goldSoft text-gold text-[11px] font-bold">${totalT} काम • ${agreedT} सहमत</span>
        </div>
        <div class="text-base font-extrabold text-stone-900 leading-snug">${p.Project_Name}</div>
        <div class="flex items-center justify-between text-xs text-stone-500 pt-1 border-t border-stone-100">
          <span class="inline-flex items-center gap-1">${ICONS.calendar}<span>${formatDateOnly(p.Deadline)}</span></span>
          <span class="text-crimson font-semibold">खोलें →</span>
        </div>
      </div>
    `;
  });

  el.innerHTML = html + `</div>`;
}

function renderProjectDrilldown(el, projectId) {
  const d = STATE.data, u = d.user;
  const p = d.projects.find(x => x.Project_ID === projectId);
  const pTasks = d.tasks.filter(t => t.Project_ID === projectId);
  el.innerHTML = `
    <div class="flex items-center justify-between mb-3">
      <button onclick="STATE.selectedProjectId=null;render()" class="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">${tStr('backProjects')}</button>
      ${u.Edit_Access ? `<button onclick="openTaskModal('${p.Project_ID}')" class="px-3.5 py-1.5 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">${tStr('addTask')}</button>` : ''}
    </div>
    <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs mb-3">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-bold text-crimson uppercase">${p.Project_ID}</span>
        <span class="inline-flex items-center gap-1 text-xs font-semibold text-stone-500">${ICONS.calendar}<span>${formatDateOnly(p.Deadline)}</span></span>
      </div>
      <h2 class="text-lg font-extrabold text-stone-900 mt-1">${p.Project_Name}</h2>
      <div class="mt-3">
        <div class="flex items-center justify-between mb-1">
          <span class="text-xs font-bold text-stone-700">प्रोजेक्ट नोट्स</span>
          ${u.Edit_Access ? `<button onclick="savePrjNotes('${p.Project_ID}')" class="px-2.5 py-1 rounded-lg bg-crimsonSoft text-crimson text-xs font-bold cursor-pointer">${tStr('saveNotes')}</button>` : ''}
        </div>
        <textarea id="notesBox" ${u.Edit_Access ? '' : 'readonly'} rows="2" class="w-full px-3 py-2 text-xs border border-stone-200 rounded-xl bg-ivory focus:outline-none focus:border-crimson">${p.Notes || ''}</textarea>
      </div>
    </div>
    <div class="space-y-2.5">${pTasks.length ? pTasks.map(t => renderCollaborativeTaskCard(t, u)).join('') : `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">इस प्रोजेक्ट में अभी कोई काम नहीं है।</div>`}</div>
  `;
}

function renderDateTimelineTab(el) {
  const d = STATE.data, u = d.user;
  const isAdmin = String(u.Role || '').toLowerCase() === 'admin';
  const sorted = [...d.tasks].sort((a, b) => {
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
  if (isAdmin) {
    const names = [...new Set(d.users.map(x => x.Name))];
    html += `<div class="no-scrollbar flex gap-1.5 overflow-x-auto pb-2 mb-2">
      <button onclick="STATE.personFilter='ALL';render()" class="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${STATE.personFilter==='ALL'?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">सभी</button>
      ${names.map(n => `<button onclick="STATE.personFilter='${n}';render()" class="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${STATE.personFilter===n?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">${n.split(' ')[0]}</button>`).join('')}
    </div>`;
  }
  const filtered = STATE.personFilter === 'ALL' ? sorted : sorted.filter(t => t.Assigned_To === STATE.personFilter);
  const grouped = {};
  filtered.forEach(t => {
    const dt = t._isNew ? 'अभी जोड़ा गया' : formatDateOnly(t.Due_Date);
    if (!grouped[dt]) grouped[dt] = [];
    grouped[dt].push(t);
  });
  Object.keys(grouped).forEach(dt => {
    html += `<div class="mb-4">
      <div class="sticky top-14 z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-goldSoft text-gold text-xs font-extrabold border border-gold/20 mb-2">${ICONS.calendar}<span>${dt}</span></div>
      <div class="space-y-2.5">${grouped[dt].map(t => renderCollaborativeTaskCard(t, u)).join('')}</div>
    </div>`;
  });
  el.innerHTML = html;
}

function renderAgreedScheduleTab(el) {
  const agreedList = STATE.data.tasks.filter(t => t.Agreement === 'Agreed').sort((a, b) => String(a.Due_Date || '9999-12-31').localeCompare(String(b.Due_Date || '9999-12-31')));
  let html = `
    <div class="bg-gradient-to-r from-crimsonSoft to-amber-50 border border-rose-200 rounded-2xl p-4 mb-3 flex items-center justify-between gap-3">
      <div><div class="text-[11px] font-bold uppercase tracking-wider text-crimson">${tStr('agreed')}</div><div class="text-lg font-extrabold text-stone-900 mt-0.5">${agreedList.length} काम तय</div></div>
      <button onclick="printReport()" class="no-print px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow inline-flex items-center gap-1.5 cursor-pointer">${ICONS.printer}<span>${tStr('printReport')}</span></button>
    </div>
  `;
  if (!agreedList.length) {
    html += `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">अभी तक किसी काम पर सहमति दर्ज नहीं है।</div>`;
  } else {
    html += `<div class="space-y-2.5">` + agreedList.map(t => `
      <div onclick="openTaskDetailModal('${t.Task_ID}')" class="bg-white border border-emerald-200 rounded-2xl p-4 shadow-2xs cursor-pointer">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">${ICONS.calendar}<span>${formatDateOnly(t.Due_Date)}</span></span>
          <span class="text-[11px] font-bold text-stone-400">${t.Project_ID}</span>
        </div>
        <div class="text-sm font-bold text-stone-900 mt-2">${t.Title}</div>
        <div class="text-xs text-stone-500 mt-1 inline-flex items-center gap-1">${ICONS.user}<span>${t.Assigned_To} ${t.External_Helper ? '• ' + t.External_Helper : ''}</span></div>
        ${t.Comments ? `<div class="mt-2">${renderSingleCommentPreview(t.Comments, t.Task_ID)}</div>` : ''}
      </div>
    `).join('') + `</div>`;
  }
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

// Show latest comment at top (max 1 on card) with small right-aligned date/time
function renderSingleCommentPreview(commentsStr, taskId) {
  const list = parseCommentList(commentsStr);
  if (!list.length) return `<div class="text-[11px] text-stone-400">अभी कोई राय नहीं है</div>`;
  const latest = list[list.length - 1];
  const initial = latest.author.charAt(0).toUpperCase() || 'स';
  const extraCount = list.length > 1 ? ` (+${list.length - 1} और)` : '';

  return `
    <div onclick="event.stopPropagation(); openTaskDetailModal('${taskId}')" class="flex items-start justify-between gap-2 bg-white border border-stone-200/90 hover:border-crimson/40 rounded-xl px-2.5 py-2 cursor-pointer transition">
      <div class="flex items-start gap-2 min-w-0">
        <span class="w-5 h-5 rounded-full bg-crimsonSoft text-crimson text-[10px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">${initial}</span>
        <div class="min-w-0 text-xs">
          <span class="font-bold text-stone-900">${latest.author}</span>
          <span class="text-stone-700 ml-1">${latest.body}</span>
          ${extraCount ? `<span class="text-[10px] font-semibold text-crimson ml-1">${extraCount}</span>` : ''}
        </div>
      </div>
      <span class="text-[10px] text-stone-400 whitespace-nowrap shrink-0">${latest.time}</span>
    </div>
  `;
}

function openTaskDetailModal(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  if (!t) return;
  const u = STATE.data.user;
  const parsed = parseCommentList(t.Comments);
  const orderedComments = STATE.commentSort === 'OLDEST' ? parsed : [...parsed].reverse();

  const commentsHtml = orderedComments.length
    ? orderedComments.map(c => {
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
    <div class="flex items-start justify-between gap-2 mb-2">
      <span class="text-[11px] font-extrabold text-crimson uppercase">${t.Project_ID} • ${t.Task_ID}</span>
      ${agreementBadge(t.Agreement)}
    </div>
    <h3 class="text-base font-extrabold text-stone-900 mb-1">${t.Title}</h3>
    <div class="text-xs text-stone-500 mb-3">तारीख: <strong>${formatDateOnly(t.Due_Date)}</strong> • ज़िम्मेदार: <strong>${t.Assigned_To}</strong> ${t.External_Helper ? '• सहयोगी: ' + t.External_Helper : ''}</div>
    ${t.Notes ? `<div class="text-xs bg-ivory border border-stone-200/70 rounded-xl p-2.5 text-stone-700 mb-3">${t.Notes}</div>` : ''}

    <div class="flex items-center justify-between mb-1.5">
      <span class="text-xs font-bold text-stone-700">सभी राय (${orderedComments.length})</span>
      <div class="flex gap-1">
        <button onclick="STATE.commentSort='NEWEST'; openTaskDetailModal('${t.Task_ID}')" class="px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${STATE.commentSort==='NEWEST'?'bg-crimson text-white':'bg-stone-100 text-stone-600'}">${tStr('newestFirst')}</button>
        <button onclick="STATE.commentSort='OLDEST'; openTaskDetailModal('${t.Task_ID}')" class="px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer ${STATE.commentSort==='OLDEST'?'bg-crimson text-white':'bg-stone-100 text-stone-600'}">${tStr('oldestFirst')}</button>
      </div>
    </div>
    <div class="space-y-2 max-h-48 overflow-y-auto no-scrollbar mb-3">${commentsHtml}</div>

    <div class="flex gap-1.5 mb-3">
      <input id="modalCmt_${t.Task_ID}" placeholder="अपनी राय लिखें..." class="flex-1 px-3 py-2 text-xs border border-stone-200 rounded-xl focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') submitModalComment('${t.Task_ID}')" />
      <button onclick="submitModalComment('${t.Task_ID}')" class="px-3.5 py-2 rounded-xl bg-stone-800 text-white text-xs font-bold cursor-pointer">${tStr('post')}</button>
    </div>

    <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100">
      <button onclick="closeModal(); promptAgreementChange('${t.Task_ID}', 'Agreed')" class="px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer">${tStr('agree')}</button>
      <button onclick="closeModal(); promptAgreementChange('${t.Task_ID}', 'Disagreed')" class="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer">${tStr('disagree')}</button>
      ${u.Edit_Access ? `<button onclick="closeModal(); openEditTaskModal('${t.Task_ID}')" class="px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">${tStr('edit')}</button>` : ''}
      <button onclick="closeModal()" class="ml-auto px-3 py-1.5 rounded-xl border border-stone-200 text-xs font-semibold text-stone-600 cursor-pointer">बंद करें</button>
    </div>
  `);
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

function renderCollaborativeTaskCard(t, u) {
  const isAgreed = t.Agreement === 'Agreed';
  const isDisagreed = t.Agreement === 'Disagreed' || t.Agreement === 'Needs_Change';
  const isDone = t.Status === 'Done';
  const who = t.External_Helper ? `${t.External_Helper} (${t.Assigned_To})` : t.Assigned_To;
  const waText = encodeURIComponent(`विवाह 2026 (${formatDateOnly(t.Due_Date)}): *${t.Title}* | ${who}`);

  return `
    <div onclick="openTaskDetailModal('${t.Task_ID}')" class="bg-white border ${t._isNew ? 'border-crimson ring-1 ring-crimson/20' : 'border-stone-200'} hover:border-crimson/40 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm font-bold text-stone-900 ${isDone ? 'line-through text-stone-400' : ''}">${t.Title}</div>
          <div class="text-[11px] text-stone-500 mt-0.5 flex flex-wrap items-center gap-1.5">
            <span class="font-semibold text-crimson">${t.Project_ID}</span>
            <span>•</span>
            <span class="inline-flex items-center gap-1">${ICONS.calendar}<span>${formatDateOnly(t.Due_Date)}</span></span>
            <span>•</span>
            <span class="inline-flex items-center gap-1">${ICONS.user}<span>${who}</span></span>
          </div>
        </div>
        <div class="flex flex-col items-end gap-1 shrink-0">
          ${agreementBadge(t.Agreement)}
          <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${isDone ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-600'}">${t.Status}</span>
        </div>
      </div>

      ${t.Notes ? `<div class="mt-2 text-xs text-stone-600 bg-ivory px-2.5 py-1.5 rounded-lg flex items-center gap-1.5">${ICONS.pin}<span>${t.Notes}</span></div>` : ''}

      <div class="mt-2.5 bg-stone-50 border border-stone-100 rounded-xl p-2.5" onclick="event.stopPropagation()">
        <div class="mb-2">${renderSingleCommentPreview(t.Comments, t.Task_ID)}</div>
        <div class="flex gap-1.5">
          <input id="cmt_${t.Task_ID}" placeholder="अपनी राय लिखें..." class="flex-1 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') submitComment('${t.Task_ID}')" />
          <button onclick="submitComment('${t.Task_ID}')" class="px-2.5 py-1.5 rounded-lg bg-stone-800 text-white text-xs font-bold cursor-pointer">${tStr('post')}</button>
        </div>
      </div>

      <div class="mt-2.5 pt-2 border-t border-stone-100 flex flex-wrap items-center gap-1.5" onclick="event.stopPropagation()">
        <button onclick="promptAgreementChange('${t.Task_ID}', 'Agreed')" class="px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${isAgreed ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'}">${ICONS.checkCircle}<span>${tStr('agree')}</span></button>
        <button onclick="promptAgreementChange('${t.Task_ID}', 'Disagreed')" class="px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${isDisagreed ? 'bg-red-600 text-white' : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'}"><span>${tStr('disagree')}</span></button>
        ${u.Edit_Access ? `<button onclick="toggleTaskDone('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer">${isDone ? tStr('reopen') : tStr('done')}</button>` : ''}
        ${u.Edit_Access ? `<button onclick="openEditTaskModal('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50 inline-flex items-center gap-1 cursor-pointer">${ICONS.edit}<span>${tStr('edit')}</span></button>` : ''}
        <a href="https://wa.me/?text=${waText}" target="_blank" class="px-2.5 py-1 rounded-lg border border-emerald-200 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1">${ICONS.share}<span>${tStr('share')}</span></a>
      </div>
    </div>
  `;
}

function promptAgreementChange(taskId, nextAgreement) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const label = nextAgreement === 'Agreed' ? tStr('agree') : tStr('disagree');
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-1.5">पुष्टि करें (${label})</h3>
    <p class="text-xs text-stone-600 leading-relaxed mb-4">क्या आप "<strong>${t ? t.Title : taskId}</strong>" को <strong>${label}</strong> चिह्नित करना चाहते हैं?</p>
    <div class="flex gap-2 justify-end">
      <button onclick="closeModal()" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">रद्द करें</button>
      <button onclick="closeModal(); toggleAgreement('${taskId}', '${nextAgreement}')" class="px-4 py-2 rounded-xl ${nextAgreement === 'Agreed' ? 'bg-emerald-700' : 'bg-red-600'} text-white text-xs font-bold cursor-pointer">हाँ, ${label}</button>
    </div>
  `);
}

function renderInvitesTab(el) {
  const d = STATE.data, u = d.user;
  const delivered = d.invitations.filter(i => i.Status === 'Delivered').length;
  const total = d.invitations.length;
  let html = `
    <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs mb-3 flex items-center justify-between">
      <div><div class="text-[11px] font-bold text-crimson uppercase">${tStr('invites')}</div><div class="text-lg font-extrabold text-stone-900">${delivered} / ${total} कार्ड दिए गए</div></div>
      ${u.Edit_Access ? `<button onclick="openAddInviteModal()" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">+ अतिथि</button>` : ''}
    </div>
    <div class="no-scrollbar flex gap-1.5 overflow-x-auto pb-2 mb-2">
      ${['ALL', 'Center', 'North', 'West', 'East', 'South', 'Outstation'].map(dir => `<button onclick="STATE.dirFilter='${dir}';render()" class="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${STATE.dirFilter===dir?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">${dir==='ALL'?'सभी':dir}</button>`).join('')}
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
  `;
  const list = STATE.dirFilter === 'ALL' ? d.invitations : d.invitations.filter(i => i.Direction === STATE.dirFilter);
  list.forEach(i => {
    const ok = i.Status === 'Delivered';
    html += `
      <div class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs flex items-center justify-between gap-2">
        <div>
          <div class="text-sm font-bold text-stone-900">${i.Guest_Name} <span class="text-xs font-normal text-stone-400">(${i.Cards})</span></div>
          <div class="text-xs text-stone-500 inline-flex items-center gap-1">${ICONS.pin}<span>${i.Area} • ${i.Direction}</span></div>
          ${ok ? `<div class="text-[11px] text-emerald-700 mt-0.5">${i.Given_By || ''} ${formatDateTimeAmPm(i.Given_At)}</div>` : ''}
        </div>
        ${u.Edit_Access ? `<button onclick="toggleInvite('${i.Invite_ID}','${ok?'Pending':'Delivered'}')" class="px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${ok?'border border-stone-200 text-stone-700':'bg-crimson text-white'}">${ok?'दिया गया':'कार्ड दें'}</button>` : `<span class="px-2 py-0.5 rounded-full text-xs font-bold ${ok?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800'}">${i.Status}</span>`}
      </div>
    `;
  });
  el.innerHTML = html + `</div>`;
}

function renderFinanceTab(el) {
  const list = STATE.data.money || [];
  el.innerHTML = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">${tStr('moneyLedger')} (${list.length})</h2>
      <button onclick="openMoneyModal('PRJ-01')" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">+ नई एंट्री</button>
    </div>
    <div class="space-y-2.5">${list.map(m => `<div class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-2xs"><div class="flex items-center justify-between font-bold text-sm"><span>${m.Vendor}</span><span class="text-emerald-700">${inr(m.Amount)}</span></div><div class="text-xs text-stone-500 mt-1">${m.Project_ID} • ${m.Type} (${m.Mode}) • ${formatDateOnly(m.Date)} • ${m.Paid_By}</div>${m.Receipt_URL ? `<a href="${m.Receipt_URL}" target="_blank" class="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-crimson">${ICONS.receipt}<span>रसीद</span></a>` : ''}</div>`).join('')}</div>
  `;
}

// ADMIN USERS & ACCESS (Base AI Credit, 1-Day Bonus Credit, Tokens Used, Finance, Edit & Planning)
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

        <div class="grid grid-cols-3 gap-2 my-3 bg-ivory p-2.5 rounded-xl border border-stone-100 text-xs">
          <div>
            <label class="text-[10px] text-stone-500 block">दैनिक क्रेडिट</label>
            <input type="number" id="cr_${u.Email}" value="${Number(u.AI_Limit || 0)}" class="w-full mt-0.5 px-2 py-1 bg-white border border-stone-200 rounded-lg text-xs font-bold" />
          </div>
          <div>
            <label class="text-[10px] text-stone-500 block">1-दिन बोनस</label>
            <input type="number" id="bn_${u.Email}" value="${Number(u.Bonus_Credit || 0)}" class="w-full mt-0.5 px-2 py-1 bg-white border border-stone-200 rounded-lg text-xs font-bold text-gold" />
          </div>
          <div>
            <span class="text-[10px] text-stone-500 block">आज / Tokens</span>
            <strong class="block mt-1.5 text-stone-800">${Number(u.Used_Today || 0)} • ${Number(u.Tokens_Used || 0)}</strong>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3.5 mb-3 text-xs text-stone-700">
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
  const logs = STATE.data.logs || [];
  el.innerHTML = `
    <div class="mb-3"><h2 class="text-lg font-extrabold text-stone-900">${tStr('myLogs')}</h2></div>
    <div class="space-y-2">${logs.map(l => `<div class="bg-white border border-stone-200 rounded-2xl p-3 text-xs"><div class="flex justify-between text-stone-400"><strong>${l.User}</strong><span>${formatDateTimeAmPm(l.Timestamp)}</span></div><div class="text-stone-800 mt-1">[${l.Category}] ${l.Details}</div></div>`).join('')}</div>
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
function toggleTaskDone(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const next = t.Status === 'Done' ? 'Pending' : 'Done';
  executeServerAction({ action: 'saveTask', task: { Task_ID: taskId, Status: next } }, () => { t.Status = next; });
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
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">${tStr('addTask')}</h3><select id="mPrj" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.projects.map(p => `<option value="${p.Project_ID}" ${p.Project_ID===defaultPrj?'selected':''}>${p.Project_Name}</option>`).join('')}</select><input id="mTitle" placeholder="काम का नाम" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="mWho" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.users.map(u => `<option value="${u.Name}">${u.Name}</option>`).join('')}</select><input id="mExt" placeholder="सहयोगी का नाम (वैकल्पिक)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="mDate" type="date" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><textarea id="mNotes" rows="2" placeholder="विवरण / नोट्स..." class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3"></textarea><button onclick="submitTask()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">सहेजें</button>`);
}
function submitTask() {
  const task = { Project_ID: document.getElementById('mPrj').value, Title: document.getElementById('mTitle').value.trim(), Assigned_To: document.getElementById('mWho').value, External_Helper: document.getElementById('mExt').value.trim(), Due_Date: document.getElementById('mDate').value, Notes: document.getElementById('mNotes').value.trim(), Agreement: 'Proposed' };
  if (!task.Title) return;
  closeModal();
  executeServerAction({ action: 'saveTask', task }, () => STATE.data.tasks.unshift({ ...task, Task_ID: 'NEW_' + Date.now(), Status: 'Pending', Comments: '', _isNew: true }));
}
function openEditTaskModal(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">${taskId} बदलें</h3><input id="eT" value="${t.Title}" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="eD" type="date" value="${String(t.Due_Date || '').slice(0, 10)}" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="eA" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option ${t.Agreement==='Draft'?'selected':''}>Draft</option><option ${t.Agreement==='Proposed'?'selected':''}>Proposed</option><option ${t.Agreement==='Agreed'?'selected':''}>Agreed</option><option ${t.Agreement==='Disagreed'?'selected':''}>Disagreed</option></select><select id="eS" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option ${t.Status==='Pending'?'selected':''}>Pending</option><option ${t.Status==='In Progress'?'selected':''}>In Progress</option><option ${t.Status==='Done'?'selected':''}>Done</option><option ${t.Status==='Cancelled'?'selected':''}>Cancelled</option></select><textarea id="eN" rows="2" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3">${t.Notes || ''}</textarea><button onclick="submitEditTask('${taskId}')" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">अपडेट करें</button>`);
}
function submitEditTask(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const task = { Task_ID: taskId, Title: document.getElementById('eT').value.trim(), Due_Date: document.getElementById('eD').value, Agreement: document.getElementById('eA').value, Status: document.getElementById('eS').value, Notes: document.getElementById('eN').value.trim() };
  closeModal();
  executeServerAction({ action: 'saveTask', task }, () => Object.assign(t, task));
}
function openNewProjectModal() {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">${tStr('newProject')}</h3><input id="pN" placeholder="प्रोजेक्ट का नाम" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pD" type="date" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pB" type="number" placeholder="अनुमानित बजट (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pDl" type="number" placeholder="तय डील (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="submitNewProject()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">बनाएं</button>`);
}
function submitNewProject() {
  const project = { Project_Name: document.getElementById('pN').value.trim(), Deadline: document.getElementById('pD').value, Budget: Number(document.getElementById('pB').value || 0), Deal: Number(document.getElementById('pDl').value || 0) };
  if (!project.Project_Name) return;
  closeModal();
  executeServerAction({ action: 'createProject', project }, () => STATE.data.projects.unshift({ Project_ID: 'PRJ-NEW', ...project }));
}
function openMoneyModal(pid) {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">नई लेन-देन एंट्री</h3><select id="mPrj" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.projects.map(p => `<option value="${p.Project_ID}" ${p.Project_ID===pid?'selected':''}>${p.Project_Name}</option>`).join('')}</select><select id="mType" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option value="Paid">भुगतान किया (Paid)</option><option value="Deal">डील तय (Deal)</option></select><input id="mVen" placeholder="वेंडर का नाम" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="mAmt" type="number" placeholder="रकम (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="mMod" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option>UPI</option><option>Cash</option><option>Bank Transfer</option></select><input id="mFile" type="file" accept="image/*,application/pdf" class="w-full text-xs mb-3" /><button onclick="submitMoney()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold cursor-pointer">सहेजें</button>`);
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
    AI_Limit: Number(document.getElementById('cr_' + email).value || 0),
    Bonus_Credit: Number(document.getElementById('bn_' + email).value || 0),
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
      <button onclick="closeModal()" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer">रद्द करें</button>
      <button onclick="confirmBackupNow()" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold cursor-pointer">हाँ, बैकअप लें</button>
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
