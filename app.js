const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby7CvtOC7Ho2nGxwmnZiaXUkHBQ3BaSWcfSyAkimXYZaf8vj8E8auzBbdfZhul7v2UO/exec';
const VERIFIED_CLIENT_ID = '31856310794-bs4ujmvpgbgkqmmvmruulodvlh4g10e3.apps.googleusercontent.com';

const CACHE_KEY = 'vivah_v12_cache';
const QUEUE_KEY = 'vivah_v12_queue';
const TOKEN_KEY = 'vivah_v12_token';

let STATE = {
  idToken: localStorage.getItem(TOKEN_KEY) || '',
  data: null,
  nav: 'projects',
  selectedProjectId: null,
  personFilter: 'ALL',
  dirFilter: 'ALL',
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

function setGlobalLoading(show, text = 'Processing...') {
  document.getElementById('globalLoaderText').innerText = text;
  document.getElementById('globalLoader').classList.toggle('hidden', !show);
}

function setSyncingState(isSyncing) {
  const b = document.getElementById('syncBadge');
  const r = document.getElementById('refreshBtn');
  if (isSyncing) {
    b.innerHTML = `<span class="spinner-sm"></span> Syncing...`;
    if (r) { r.disabled = true; r.innerHTML = `<span class="spinner-sm"></span>`; }
  } else {
    if (r) { r.disabled = false; r.innerText = '↻'; }
    updateSyncBadge();
  }
}

// Date & Time Formatters: DD/MM/YYYY and DD/MM/YYYY, hh:mm AM/PM
function formatDateOnly(val) {
  if (!val) return 'TBD';
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(s);
  if (isNaN(d.getTime())) return s.slice(0, 10);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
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
  hours = hours % 12;
  if (hours === 0) hours = 12;
  const hh = String(hours).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh}:${mins} ${ampm}`;
}

function formatAiAnswer(raw) {
  if (!raw) return '';
  let clean = String(raw)
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean.replace(/\n/g, '<br/>');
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
  const cached = localStorage.getItem(CACHE_KEY);
  if (cached && STATE.idToken) {
    STATE.data = JSON.parse(cached);
    bootUI(false);
  }
  if (STATE.idToken) refreshFromServer(true, !cached);
  else initGoogleButton();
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

  if (!popup) {
    window.location.href = authUrl;
    return;
  }

  statusEl.innerText = 'Complete Google sign-in in popup...';
  const timer = setInterval(() => {
    try {
      if (popup.closed) {
        clearInterval(timer);
        statusEl.innerText = 'Sign-in cancelled. Tap button to try again.';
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
          statusEl.innerText = 'Verifying family access...';
          refreshFromServer(true, true);
        }
      }
    } catch (e) {}
  }, 300);
}

function initGoogleButton() {
  const statusEl = document.getElementById('loginStatus');
  const btnWrap = document.getElementById('googleBtnWrap');
  statusEl.innerText = 'Sign in with your family Gmail';
  btnWrap.innerHTML = `
    <button onclick="launchGoogleOAuthPopup()" class="w-full max-w-[260px] py-2.5 px-4 rounded-full bg-[#1A73E8] hover:bg-[#1557B0] text-white text-sm font-semibold shadow-md flex items-center justify-center gap-2.5 transition cursor-pointer">
      <span class="w-5 h-5 rounded-full bg-white text-[#1A73E8] font-extrabold text-xs flex items-center justify-center">G</span>
      <span>Sign in with Google</span>
    </button>
  `;
  fetch(APPS_SCRIPT_URL + '?t=' + Date.now()).then(r => r.json()).then(cfg => {
    if (cfg && cfg.appName) document.getElementById('loginAppTitle').innerText = cfg.appName;
  }).catch(() => {});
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
  if (showOverlay) setGlobalLoading(true, 'Loading data...');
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
      localStorage.removeItem(TOKEN_KEY);
      document.getElementById('loginStatus').innerText = res.message || 'Sign in again';
      initGoogleButton();
      return;
    }
    STATE.data = res.data;
    localStorage.setItem(CACHE_KEY, JSON.stringify(STATE.data));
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
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('pendingScreen').classList.add('hidden');
  if (checkPin && u.PIN && u.PIN.length === 4 && !sessionStorage.getItem('pin_ok')) {
    document.getElementById('pinScreen').classList.remove('hidden');
    return;
  }
  document.getElementById('pinScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  document.getElementById('headerAppName').innerText = STATE.data.appName || 'Vivah 2026';

  const av = document.getElementById('avatarBtn');
  av.innerHTML = u.picture ? `<img src="${u.picture}" class="w-full h-full object-cover"/>` : (u.Name || 'U')[0].toUpperCase();
  document.getElementById('profName').innerText = u.Name;
  document.getElementById('profRole').innerText = `${u.Role} • ${u.Email}`;

  document.getElementById('navFinanceDrawer').classList.toggle('hidden', !u.Finance_Access);
  document.getElementById('navUsersDrawer').classList.toggle('hidden', u.Role !== 'Admin');
  document.getElementById('navLogsDrawer').classList.toggle('hidden', u.Role !== 'Admin');
  document.getElementById('navBackupDrawer').classList.toggle('hidden', u.Role !== 'Admin');

  updateSyncBadge();
  render();
}

function verifyPin() {
  if (document.getElementById('pinInput').value.trim() === String(STATE.data.user.PIN)) {
    sessionStorage.setItem('pin_ok', '1');
    bootUI(false);
  } else {
    document.getElementById('pinError').innerText = 'Wrong PIN';
  }
}

function logoutUser() { localStorage.clear(); sessionStorage.clear(); location.reload(); }
function adjustScale(d) {
  STATE.scale = Math.min(1.25, Math.max(0.88, +(STATE.scale + d).toFixed(2)));
  localStorage.setItem('vivah_scale', STATE.scale);
  document.documentElement.style.setProperty('--scale', STATE.scale);
}

function executeServerAction(payload, optimistic, loadingMsg = 'Saving...') {
  if (STATE.busy) return;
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

  STATE.busy = true;
  setGlobalLoading(true, loadingMsg);
  setSyncingState(true);

  api(payload).then(r => {
    setGlobalLoading(false);
    setSyncingState(false);
    STATE.busy = false;
    if (r.status === 'ok') {
      refreshFromServer(false, false);
    } else {
      alert(r.message || 'Action failed');
    }
  }).catch(() => {
    setGlobalLoading(false);
    setSyncingState(false);
    STATE.busy = false;
  });
}

async function syncOfflineQueue() {
  const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  if (!q.length || !navigator.onLine || STATE.busy) return;
  STATE.busy = true;
  setSyncingState(true);
  const r = await api({ action: 'batchSync', queue: q });
  setSyncingState(false);
  STATE.busy = false;
  if (r.status === 'ok') { localStorage.removeItem(QUEUE_KEY); updateSyncBadge(); refreshFromServer(false, false); }
}

function updateSyncBadge() {
  const b = document.getElementById('syncBadge');
  const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  if (!navigator.onLine) {
    b.className = 'mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800';
    b.innerText = `● Offline (${q.length})`;
  } else if (q.length) {
    b.className = 'mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800';
    b.innerText = `↻ Sync (${q.length})`;
  } else {
    b.className = 'mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800';
    b.innerText = '● Live Synced';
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
function openNav(navKey) { STATE.nav = navKey; STATE.selectedProjectId = null; closeAllMenus(); render(); }

function inr(n) { return (n === null || n === undefined) ? '—' : '₹' + Number(n).toLocaleString('en-IN'); }

function agreementBadge(ag) {
  const val = ag || 'Proposed';
  if (val === 'Agreed') return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">✓ Agreed</span>`;
  if (val === 'Needs_Change') return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">! Needs Change</span>`;
  return `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">${val}</span>`;
}

function render() {
  const el = document.getElementById('mainView');
  if (!STATE.data) return;
  highlightNav();
  if (STATE.selectedProjectId) return renderProjectDrilldown(el, STATE.selectedProjectId);
  switch (STATE.nav) {
    case 'projects': renderProjectsTab(el); break;
    case 'timeline': renderDateTimelineTab(el); break;
    case 'agreed': renderAgreedScheduleTab(el); break;
    case 'invites': renderInvitesTab(el); break;
    case 'ai': renderAiTab(el); break;
    case 'finance': renderFinanceTab(el); break;
    case 'users': renderUsersTab(el); break;
    case 'logs': renderLogsTab(el); break;
    default: renderProjectsTab(el);
  }
}

// CLEAN, EASY-TO-UNDERSTAND PROJECTS UI
function renderProjectsTab(el) {
  const d = STATE.data, u = d.user;
  let html = `
    <div class="flex items-center justify-between mb-4">
      <div>
        <h2 class="text-xl font-extrabold text-stone-900">Wedding Projects</h2>
        <p class="text-xs text-stone-500">Select a category to review tasks, dates & family comments</p>
      </div>
      ${u.Role === 'Admin' ? `<button onclick="openNewProjectModal()" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow-sm hover:opacity-95">+ New Project</button>` : ''}
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
  `;

  d.projects.forEach(p => {
    const pTasks = d.tasks.filter(t => t.Project_ID === p.Project_ID);
    const totalT = pTasks.length;
    const agreedT = pTasks.filter(t => t.Agreement === 'Agreed').length;
    const pct = totalT > 0 ? Math.round((agreedT / totalT) * 100) : 0;

    html += `
      <div onclick="STATE.selectedProjectId='${p.Project_ID}';render()" class="bg-white border border-stone-200 hover:border-crimson/50 rounded-2xl p-4 shadow-sm cursor-pointer transition flex flex-col justify-between gap-3">
        <div>
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="px-2 py-0.5 rounded-md bg-crimsonSoft text-crimson text-[11px] font-extrabold">${p.Project_ID}</span>
            <span class="text-[11px] font-semibold text-stone-500">📅 ${formatDateOnly(p.Deadline)}</span>
          </div>
          <div class="text-base font-extrabold text-stone-900 leading-snug">${p.Project_Name}</div>
        </div>

        <div>
          <div class="flex items-center justify-between text-[11px] font-semibold text-stone-600 mb-1">
            <span>${totalT} Tasks</span>
            <span class="text-emerald-700">${agreedT} Agreed (${pct}%)</span>
          </div>
          <div class="w-full h-1.5 bg-stone-100 rounded-full overflow-hidden">
            <div class="h-full bg-gradient-to-r from-crimson to-gold rounded-full" style="width:${pct}%"></div>
          </div>
        </div>

        ${u.Finance_Access ? `
          <div class="pt-2.5 border-t border-stone-100 grid grid-cols-3 gap-2 text-xs">
            <div><span class="text-[10px] text-stone-400 block">Deal</span><strong class="text-stone-800">${inr(p.Deal)}</strong></div>
            <div><span class="text-[10px] text-stone-400 block">Paid</span><strong class="text-emerald-700">${inr(p.Paid)}</strong></div>
            <div><span class="text-[10px] text-stone-400 block">Balance</span><strong class="text-crimson">${inr(p.Balance)}</strong></div>
          </div>
        ` : ''}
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
      <button onclick="STATE.selectedProjectId=null;render()" class="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-bold text-stone-700">← Back to Projects</button>
      ${u.Edit_Access ? `<button onclick="openTaskModal('${p.Project_ID}')" class="px-3.5 py-1.5 rounded-xl bg-crimson text-white text-xs font-bold">+ Add Task</button>` : ''}
    </div>
    <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-sm mb-3">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-bold text-crimson uppercase">${p.Project_ID}</span>
        <span class="text-xs font-semibold text-stone-500">📅 ${formatDateOnly(p.Deadline)}</span>
      </div>
      <h2 class="text-lg font-extrabold text-stone-900 mt-1">${p.Project_Name}</h2>
      <div class="mt-3">
        <div class="flex items-center justify-between mb-1">
          <span class="text-xs font-bold text-stone-700">Project Notes</span>
          ${u.Edit_Access ? `<button onclick="savePrjNotes('${p.Project_ID}')" class="px-2.5 py-1 rounded-lg bg-crimsonSoft text-crimson text-xs font-bold">Save Notes</button>` : ''}
        </div>
        <textarea id="notesBox" ${u.Edit_Access ? '' : 'readonly'} rows="2" class="w-full px-3 py-2 text-xs border border-stone-200 rounded-xl bg-ivory focus:outline-none focus:border-crimson">${p.Notes || ''}</textarea>
      </div>
    </div>
    <div class="space-y-2.5">${pTasks.length ? pTasks.map(t => renderCollaborativeTaskCard(t, u)).join('') : `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">No tasks in this project yet.</div>`}</div>
  `;
}

function renderDateTimelineTab(el) {
  const d = STATE.data, u = d.user;
  const sorted = [...d.tasks].sort((a, b) => String(a.Due_Date || '9999-12-31').localeCompare(String(b.Due_Date || '9999-12-31')));
  let html = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">Schedule By Date</h2>
      ${u.Edit_Access ? `<button onclick="openTaskModal()" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow-sm">+ Add Item</button>` : ''}
    </div>
  `;
  if (u.Role === 'Admin') {
    const names = [...new Set(d.users.map(x => x.Name))];
    html += `<div class="flex gap-1.5 overflow-x-auto pb-2 mb-2">
      <button onclick="STATE.personFilter='ALL';render()" class="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${STATE.personFilter==='ALL'?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">All</button>
      ${names.map(n => `<button onclick="STATE.personFilter='${n}';render()" class="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${STATE.personFilter===n?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">${n.split(' ')[0]}</button>`).join('')}
    </div>`;
  }
  const filtered = STATE.personFilter === 'ALL' ? sorted : sorted.filter(t => t.Assigned_To === STATE.personFilter);
  const grouped = {};
  filtered.forEach(t => {
    const dt = formatDateOnly(t.Due_Date);
    if (!grouped[dt]) grouped[dt] = [];
    grouped[dt].push(t);
  });
  Object.keys(grouped).forEach(dt => {
    html += `<div class="mb-4">
      <div class="sticky top-14 z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-goldSoft text-gold text-xs font-extrabold border border-gold/20 mb-2"><span>📅</span><span>${dt}</span></div>
      <div class="space-y-2.5">${grouped[dt].map(t => renderCollaborativeTaskCard(t, u)).join('')}</div>
    </div>`;
  });
  el.innerHTML = html;
}

function renderAgreedScheduleTab(el) {
  const agreedList = STATE.data.tasks.filter(t => t.Agreement === 'Agreed').sort((a, b) => String(a.Due_Date || '9999-12-31').localeCompare(String(b.Due_Date || '9999-12-31')));
  let html = `
    <div class="bg-gradient-to-r from-crimsonSoft to-amber-50 border border-rose-200 rounded-2xl p-4 mb-3 flex items-center justify-between gap-3">
      <div><div class="text-[11px] font-bold uppercase tracking-wider text-crimson">Final Agreed Schedule</div><div class="text-lg font-extrabold text-stone-900 mt-0.5">${agreedList.length} Items Agreed</div></div>
      <button onclick="printReport()" class="no-print px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow">📄 Print / PDF</button>
    </div>
  `;
  if (!agreedList.length) {
    html += `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">No items marked Agreed yet.</div>`;
  } else {
    html += `<div class="space-y-2.5">` + agreedList.map(t => `
      <div class="bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800">📅 ${formatDateOnly(t.Due_Date)}</span>
          <span class="text-[11px] font-bold text-stone-400">${t.Project_ID}</span>
        </div>
        <div class="text-sm font-bold text-stone-900 mt-2">${t.Title}</div>
        <div class="text-xs text-stone-500 mt-1">👤 ${t.Assigned_To} ${t.External_Helper ? '• ' + t.External_Helper : ''}</div>
        ${t.Comments ? `<div class="mt-2 text-xs bg-stone-50 border border-stone-100 rounded-xl p-2 text-stone-700">💬 ${t.Comments}</div>` : ''}
      </div>
    `).join('') + `</div>`;
  }
  el.innerHTML = html;
}

function renderCollaborativeTaskCard(t, u) {
  const isAgreed = t.Agreement === 'Agreed';
  const isDone = t.Status === 'Done';
  const who = t.External_Helper ? `${t.External_Helper} (${t.Assigned_To})` : t.Assigned_To;
  const waText = encodeURIComponent(`Vivah 2026 (${formatDateOnly(t.Due_Date)}): *${t.Title}* | ${t.Agreement || 'Proposed'} | ${who}`);
  return `
    <div class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-sm">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm font-bold text-stone-900 ${isDone ? 'line-through text-stone-400' : ''}">${t.Title}</div>
          <div class="text-[11px] text-stone-500 mt-0.5"><span class="font-semibold text-crimson">${t.Project_ID}</span> • 📅 ${formatDateOnly(t.Due_Date)} • 👤 ${who}</div>
        </div>
        <div class="flex flex-col items-end gap-1 shrink-0">
          ${agreementBadge(t.Agreement)}
          <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${isDone ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-600'}">${t.Status}</span>
        </div>
      </div>
      ${t.Notes ? `<div class="mt-2 text-xs text-stone-600 bg-ivory px-2.5 py-1.5 rounded-lg">📌 ${t.Notes}</div>` : ''}
      <div class="mt-2.5 bg-stone-50 border border-stone-100 rounded-xl p-2.5">
        <div class="text-xs text-stone-700 leading-relaxed mb-2">${t.Comments ? '💬 ' + t.Comments : '<span class="text-stone-400">No comments yet</span>'}</div>
        <div class="flex gap-1.5">
          <input id="cmt_${t.Task_ID}" placeholder="Add comment..." class="flex-1 px-2.5 py-1.5 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') submitComment('${t.Task_ID}')" />
          <button onclick="submitComment('${t.Task_ID}')" class="px-2.5 py-1.5 rounded-lg bg-stone-800 text-white text-xs font-bold">Post</button>
        </div>
      </div>
      <div class="mt-2.5 pt-2 border-t border-stone-100 flex flex-wrap items-center gap-1.5">
        <button onclick="toggleAgreement('${t.Task_ID}', '${isAgreed ? 'Proposed' : 'Agreed'}')" class="px-2.5 py-1 rounded-lg text-xs font-bold ${isAgreed ? 'bg-emerald-100 text-emerald-800' : 'bg-crimson text-white'}">${isAgreed ? '✓ Agreed' : '👍 Agree'}</button>
        ${u.Edit_Access ? `<button onclick="toggleTaskDone('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50">${isDone ? '↩ Reopen' : '✓ Done'}</button>` : ''}
        ${u.Edit_Access ? `<button onclick="openEditTaskModal('${t.Task_ID}')" class="px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50">✏️ Edit</button>` : ''}
        <a href="https://wa.me/?text=${waText}" target="_blank" class="px-2.5 py-1 rounded-lg border border-emerald-200 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">📲 Share</a>
      </div>
    </div>
  `;
}

function renderInvitesTab(el) {
  const d = STATE.data, u = d.user;
  const delivered = d.invitations.filter(i => i.Status === 'Delivered').length;
  const total = d.invitations.length;
  let html = `
    <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-sm mb-3 flex items-center justify-between">
      <div><div class="text-[11px] font-bold text-crimson uppercase">Invitations</div><div class="text-lg font-extrabold text-stone-900">${delivered} / ${total} Delivered</div></div>
      ${u.Edit_Access ? `<button onclick="openAddInviteModal()" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold">+ Guest</button>` : ''}
    </div>
    <div class="flex gap-1.5 overflow-x-auto pb-2 mb-2">
      ${['ALL', 'Center', 'North', 'West', 'East', 'South', 'Outstation'].map(dir => `<button onclick="STATE.dirFilter='${dir}';render()" class="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${STATE.dirFilter===dir?'bg-crimson text-white':'bg-white border border-stone-200 text-stone-600'}">${dir}</button>`).join('')}
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
  `;
  const list = STATE.dirFilter === 'ALL' ? d.invitations : d.invitations.filter(i => i.Direction === STATE.dirFilter);
  list.forEach(i => {
    const ok = i.Status === 'Delivered';
    html += `
      <div class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-sm flex items-center justify-between gap-2">
        <div>
          <div class="text-sm font-bold text-stone-900">${i.Guest_Name} <span class="text-xs font-normal text-stone-400">(${i.Cards})</span></div>
          <div class="text-xs text-stone-500">📍 ${i.Area} • ${i.Direction}</div>
          ${ok ? `<div class="text-[11px] text-emerald-700 mt-0.5">✓ ${i.Given_By || ''} ${formatDateTimeAmPm(i.Given_At)}</div>` : ''}
        </div>
        ${u.Edit_Access ? `<button onclick="toggleInvite('${i.Invite_ID}','${ok?'Pending':'Delivered'}')" class="px-3 py-1.5 rounded-xl text-xs font-bold ${ok?'border border-stone-200 text-stone-700':'bg-crimson text-white'}">${ok?'✓ Given':'Mark Given'}</button>` : `<span class="px-2 py-0.5 rounded-full text-xs font-bold ${ok?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800'}">${i.Status}</span>`}
      </div>
    `;
  });
  el.innerHTML = html + `</div>`;
}

// WHATSAPP / MKS STYLE AI HELPER WITH VOICE INPUT & HUMAN FORMATTING
function renderAiTab(el) {
  const u = STATE.data.user;
  if (u.AI_Limit <= 0 && u.Role !== 'Admin') {
    el.innerHTML = `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">🔒 AI Assistant disabled.</div>`;
    return;
  }
  el.innerHTML = `
    <div class="bg-white border border-stone-200 rounded-2xl p-3.5 mb-3 flex items-center justify-between shadow-sm">
      <div class="flex items-center gap-2">
        <span class="w-8 h-8 rounded-full bg-crimsonSoft text-crimson flex items-center justify-center text-sm font-bold">✨</span>
        <div>
          <div class="text-sm font-extrabold text-stone-900">Vivah Assistant</div>
          <div class="text-[11px] text-emerald-700 font-semibold">● Online</div>
        </div>
      </div>
      <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-goldSoft text-gold">${u.AI_Limit} left today</span>
    </div>

    <div id="aiChatBox" class="bg-[#EFEAE2]/60 border border-stone-200 rounded-2xl p-3.5 space-y-2.5 max-h-[54vh] overflow-y-auto mb-3">
      <div class="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs text-stone-800 max-w-[88%] shadow-xs leading-relaxed">
        Namaste ${u.Name.split(' ')[0]}! Ask about dates, agreed tasks, comments, or invitations.
      </div>
      ${STATE.chat.map(m => {
        if (m.loading) {
          return `<div class="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs text-stone-500 inline-flex items-center gap-2 shadow-xs"><span class="spinner-sm"></span><span>Typing...</span></div>`;
        }
        if (m.role === 'user') {
          return `<div class="bg-crimson text-white rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs leading-relaxed max-w-[85%] ml-auto shadow-xs">${m.text}</div>`;
        }
        return `<div class="bg-white border border-stone-200 text-stone-800 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs leading-relaxed max-w-[90%] shadow-xs">${formatAiAnswer(m.text)}</div>`;
      }).join('')}
    </div>

    <div class="flex items-center gap-2">
      <button onclick="voiceAsk()" title="Speak" class="w-10 h-10 rounded-full bg-white border border-stone-200 text-stone-700 hover:border-crimson flex items-center justify-center text-base shrink-0 shadow-xs">🎤</button>
      <input id="aiQ" placeholder="Type or tap mic..." class="flex-1 px-3.5 py-2.5 text-sm bg-white border border-stone-200 rounded-full focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') askAI()" />
      <button onclick="askAI()" class="px-4 py-2.5 rounded-full bg-crimson text-white text-xs font-bold shadow-sm">Send</button>
    </div>
  `;
  const box = document.getElementById('aiChatBox');
  if (box) box.scrollTop = box.scrollHeight;
}

function voiceAsk() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert('Voice input not supported in this browser.');
  const rec = new SR();
  rec.lang = 'hi-IN';
  rec.interimResults = false;
  rec.onresult = (e) => {
    const spoken = e.results[0][0].transcript;
    const inp = document.getElementById('aiQ');
    if (inp) { inp.value = spoken; askAI(); }
  };
  rec.start();
}

function renderFinanceTab(el) {
  const list = STATE.data.money || [];
  el.innerHTML = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">Money Ledger (${list.length})</h2>
      <button onclick="openMoneyModal('PRJ-01')" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold">+ Entry</button>
    </div>
    <div class="space-y-2.5">${list.map(m => `<div class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-sm"><div class="flex items-center justify-between font-bold text-sm"><span>${m.Vendor}</span><span class="text-emerald-700">${inr(m.Amount)}</span></div><div class="text-xs text-stone-500 mt-1">${m.Project_ID} • ${m.Type} (${m.Mode}) • ${formatDateOnly(m.Date)} • ${m.Paid_By}</div>${m.Receipt_URL ? `<a href="${m.Receipt_URL}" target="_blank" class="mt-2 inline-block px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-crimson">🧾 Receipt</a>` : ''}</div>`).join('')}</div>
  `;
}

function renderUsersTab(el) {
  const users = STATE.data.users || [];
  el.innerHTML = `
    <div class="mb-3"><h2 class="text-lg font-extrabold text-stone-900">Users & Access</h2></div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${users.map(u => `<div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-sm"><div class="flex items-center justify-between gap-2"><div class="min-w-0"><div class="text-sm font-bold text-stone-900 truncate">${u.Name}</div><div class="text-xs text-stone-500 truncate">${u.Email}</div></div><select id="st_${u.Email}" class="px-2 py-1 text-xs border border-stone-200 rounded-lg bg-ivory"><option ${u.Status==='Approved'?'selected':''}>Approved</option><option ${u.Status==='Pending'?'selected':''}>Pending</option><option ${u.Status==='Blocked'?'selected':''}>Blocked</option></select></div><div class="flex items-center gap-4 my-3 text-xs text-stone-700"><label class="inline-flex items-center gap-1.5"><input type="checkbox" id="fa_${u.Email}" ${u.Finance_Access?'checked':''}/> Finance</label><label class="inline-flex items-center gap-1.5"><input type="checkbox" id="ea_${u.Email}" ${u.Edit_Access?'checked':''}/> Edit</label></div><button onclick="saveUser('${u.Email}')" class="px-3 py-1.5 rounded-xl bg-crimson text-white text-xs font-bold">Save</button></div>`).join('')}</div>
  `;
}

function renderLogsTab(el) {
  const logs = STATE.data.logs || [];
  el.innerHTML = `
    <div class="mb-3"><h2 class="text-lg font-extrabold text-stone-900">Activity Logs</h2></div>
    <div class="space-y-2">${logs.map(l => `<div class="bg-white border border-stone-200 rounded-2xl p-3 text-xs"><div class="flex justify-between text-stone-400"><strong>${l.User}</strong><span>${formatDateTimeAmPm(l.Timestamp)}</span></div><div class="text-stone-800 mt-1">[${l.Category}] ${l.Details}</div></div>`).join('')}</div>
  `;
}

function submitComment(taskId) {
  const inp = document.getElementById('cmt_' + taskId);
  const text = (inp.value || '').trim();
  if (!text) return;
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const first = (STATE.data.user.Name || 'Member').split(' ')[0];
  executeServerAction(
    { action: 'addTaskComment', taskId, commentText: text },
    () => { t.Comments = t.Comments ? `${t.Comments} | [${first}]: ${text}` : `[${first}]: ${text}`; },
    'Posting comment...'
  );
}
function toggleAgreement(taskId, agreement) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  executeServerAction(
    { action: 'toggleTaskAgreement', taskId, agreement },
    () => { t.Agreement = agreement; },
    'Updating agreement...'
  );
}
function toggleTaskDone(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const next = t.Status === 'Done' ? 'Pending' : 'Done';
  executeServerAction(
    { action: 'saveTask', task: { Task_ID: taskId, Status: next } },
    () => { t.Status = next; },
    'Updating status...'
  );
}
function savePrjNotes(projectId) {
  const notes = document.getElementById('notesBox').value;
  const p = STATE.data.projects.find(x => x.Project_ID === projectId);
  executeServerAction(
    { action: 'saveProjectNotes', projectId, notes },
    () => { p.Notes = notes; },
    'Saving notes...'
  );
}
function toggleInvite(inviteId, status) {
  const inv = STATE.data.invitations.find(x => x.Invite_ID === inviteId);
  executeServerAction(
    { action: 'toggleInvite', inviteId, status },
    () => { inv.Status = status; inv.Given_By = STATE.data.user.Name; inv.Given_At = new Date().toISOString(); },
    'Updating invitation...'
  );
}
function openTaskModal(defaultPrj = 'PRJ-01') {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Add Item</h3><select id="mPrj" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.projects.map(p => `<option value="${p.Project_ID}" ${p.Project_ID===defaultPrj?'selected':''}>${p.Project_Name}</option>`).join('')}</select><input id="mTitle" placeholder="Title" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="mWho" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.users.map(u => `<option value="${u.Name}">${u.Name}</option>`).join('')}</select><input id="mExt" placeholder="External helper (optional)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="mDate" type="date" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><textarea id="mNotes" rows="2" placeholder="Notes..." class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3"></textarea><button onclick="submitTask()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Save</button>`);
}
function submitTask() {
  const task = { Project_ID: document.getElementById('mPrj').value, Title: document.getElementById('mTitle').value.trim(), Assigned_To: document.getElementById('mWho').value, External_Helper: document.getElementById('mExt').value.trim(), Due_Date: document.getElementById('mDate').value, Notes: document.getElementById('mNotes').value.trim(), Agreement: 'Proposed' };
  if (!task.Title) return;
  closeModal();
  executeServerAction({ action: 'saveTask', task }, () => STATE.data.tasks.unshift({ ...task, Task_ID: 'NEW', Status: 'Pending', Comments: '' }), 'Saving item...');
}
function openEditTaskModal(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Edit ${taskId}</h3><input id="eT" value="${t.Title}" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="eD" type="date" value="${String(t.Due_Date || '').slice(0, 10)}" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="eA" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option ${t.Agreement==='Draft'?'selected':''}>Draft</option><option ${t.Agreement==='Proposed'?'selected':''}>Proposed</option><option ${t.Agreement==='Agreed'?'selected':''}>Agreed</option><option ${t.Agreement==='Needs_Change'?'selected':''}>Needs_Change</option></select><select id="eS" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option ${t.Status==='Pending'?'selected':''}>Pending</option><option ${t.Status==='In Progress'?'selected':''}>In Progress</option><option ${t.Status==='Done'?'selected':''}>Done</option><option ${t.Status==='Cancelled'?'selected':''}>Cancelled</option></select><textarea id="eN" rows="2" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3">${t.Notes || ''}</textarea><button onclick="submitEditTask('${taskId}')" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Update</button>`);
}
function submitEditTask(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const task = { Task_ID: taskId, Title: document.getElementById('eT').value.trim(), Due_Date: document.getElementById('eD').value, Agreement: document.getElementById('eA').value, Status: document.getElementById('eS').value, Notes: document.getElementById('eN').value.trim() };
  closeModal();
  executeServerAction({ action: 'saveTask', task }, () => Object.assign(t, task), 'Updating...');
}
function openNewProjectModal() {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">New Project</h3><input id="pN" placeholder="Project Name" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pD" type="date" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pB" type="number" placeholder="Budget (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pDl" type="number" placeholder="Finalized Deal (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="submitNewProject()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Create</button>`);
}
function submitNewProject() {
  const project = { Project_Name: document.getElementById('pN').value.trim(), Deadline: document.getElementById('pD').value, Budget: Number(document.getElementById('pB').value || 0), Deal: Number(document.getElementById('pDl').value || 0) };
  if (!project.Project_Name) return;
  closeModal();
  executeServerAction({ action: 'createProject', project }, null, 'Creating project...');
}
function openMoneyModal(pid) {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Record Entry</h3><select id="mPrj" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.projects.map(p => `<option value="${p.Project_ID}" ${p.Project_ID===pid?'selected':''}>${p.Project_Name}</option>`).join('')}</select><select id="mType" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option value="Paid">Paid</option><option value="Deal">Deal</option></select><input id="mVen" placeholder="Vendor Name" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="mAmt" type="number" placeholder="Amount (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="mMod" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option>UPI</option><option>Cash</option><option>Bank Transfer</option></select><input id="mFile" type="file" accept="image/*,application/pdf" class="w-full text-xs mb-3" /><button onclick="submitMoney()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Save</button>`);
}
function submitMoney() {
  const f = document.getElementById('mFile').files[0];
  const entry = { Project_ID: document.getElementById('mPrj').value, Type: document.getElementById('mType').value, Vendor: document.getElementById('mVen').value.trim(), Amount: Number(document.getElementById('mAmt').value || 0), Mode: document.getElementById('mMod').value };
  if (!entry.Vendor || !entry.Amount) return;
  if (f) {
    setGlobalLoading(true, 'Uploading receipt...');
    const r = new FileReader();
    r.onload = e => { entry.receiptBase64 = e.target.result; entry.receiptMimeType = f.type; closeModal(); executeServerAction({ action: 'saveMoney', entry }, null, 'Saving entry...'); };
    r.readAsDataURL(f);
  } else { closeModal(); executeServerAction({ action: 'saveMoney', entry }, null, 'Saving entry...'); }
}
function openAddInviteModal() {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Add Guest</h3><input id="iN" placeholder="Guest Name" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="iA" placeholder="Village / City" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="iD" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option>Center</option><option>North</option><option>West</option><option>East</option><option>South</option><option>Outstation</option></select><input id="iC" type="number" value="1" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="submitInvite()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Add</button>`);
}
function submitInvite() {
  const invite = { Guest_Name: document.getElementById('iN').value.trim(), Area: document.getElementById('iA').value.trim(), Direction: document.getElementById('iD').value, Cards: Number(document.getElementById('iC').value || 1) };
  if (!invite.Guest_Name) return;
  closeModal();
  executeServerAction({ action: 'addInvite', invite }, () => STATE.data.invitations.push({ ...invite, Invite_ID: 'NEW', Status: 'Pending' }), 'Adding guest...');
}
function saveUser(email) {
  const target = { Email: email, Status: document.getElementById('st_' + email).value, Finance_Access: document.getElementById('fa_' + email).checked, Edit_Access: document.getElementById('ea_' + email).checked };
  executeServerAction({ action: 'updateUser', target }, null, 'Updating access...');
}
function openPinSetup() {
  closeAllMenus();
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Set 4-Digit PIN</h3><input id="pBox" maxlength="4" inputmode="numeric" placeholder="4 digits" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="savePin()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Save</button>`);
}
function savePin() {
  const pin = document.getElementById('pBox').value.trim();
  closeModal();
  executeServerAction({ action: 'updatePin', pin }, () => { STATE.data.user.PIN = pin; }, 'Saving PIN...');
}
async function askAI() {
  const inp = document.getElementById('aiQ'); const q = inp.value.trim(); if (!q || STATE.busy) return; inp.value = '';
  STATE.busy = true;
  STATE.chat.push({ role: 'user', text: q }, { role: 'ai', loading: true });
  render();
  try {
    const res = await api({ action: 'askAI', question: q });
    STATE.chat.pop();
    if (res.status === 'ok') {
      STATE.data.user.AI_Limit = res.result.remaining;
      STATE.chat.push({ role: 'ai', text: res.result.answer });
    } else {
      STATE.chat.push({ role: 'ai', text: '⚠️ ' + res.message });
    }
  } catch (e) {
    STATE.chat.pop();
    STATE.chat.push({ role: 'ai', text: '⚠️ Network error. Try again.' });
  }
  STATE.busy = false;
  render();
}
function printReport() { closeAllMenus(); window.print(); }

// Confirmation prompt before starting Drive Backup
function backupNow() {
  closeAllMenus();
  showModal(`
    <h3 class="text-base font-extrabold text-crimson mb-2">Confirm Drive Backup</h3>
    <p class="text-xs text-stone-600 leading-relaxed mb-4">Create a fresh backup copy of your Google Sheet in Google Drive now?</p>
    <div class="flex gap-2 justify-end">
      <button onclick="closeModal()" class="px-4 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-700">Cancel</button>
      <button onclick="confirmBackupNow()" class="px-4 py-2 rounded-xl bg-crimson text-white text-xs font-bold">Yes, Backup Now</button>
    </div>
  `);
}

async function confirmBackupNow() {
  if (STATE.busy) return;
  closeModal();
  STATE.busy = true;
  setGlobalLoading(true, 'Creating Drive backup...');
  try {
    const r = await api({ action: 'backupNow' });
    setGlobalLoading(false);
    STATE.busy = false;
    alert(r.status === 'ok' ? 'Backup saved: ' + r.result.name : r.message);
  } catch (e) {
    setGlobalLoading(false);
    STATE.busy = false;
    alert('Backup failed. Please try again.');
  }
}

function showModal(h) { document.getElementById('modalContent').innerHTML = h; document.getElementById('modal').classList.remove('hidden'); }
function closeModal() { document.getElementById('modal').classList.add('hidden'); }
