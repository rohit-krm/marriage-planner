let STATE = {
  idToken: localStorage.getItem(TOKEN_KEY) || '',
  data: null,
  nav: 'projects',
  selectedProjectId: null,
  personFilter: 'ALL',
  dirFilter: 'ALL',
  scale: parseFloat(localStorage.getItem('vivah_scale') || '1'),
  chat: []
};

document.documentElement.style.setProperty('--scale', STATE.scale);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.unregister())).catch(() => {});
}

window.addEventListener('online', () => { updateSyncBadge(); syncOfflineQueue(); });
window.addEventListener('offline', () => updateSyncBadge());

function setGlobalLoading(show, text = 'Syncing...') {
  document.getElementById('globalLoaderText').innerText = text;
  document.getElementById('globalLoader').classList.toggle('hidden', !show);
}

function setSyncingState(isSyncing) {
  const b = document.getElementById('syncBadge');
  const r = document.getElementById('refreshBtn');
  if (isSyncing) {
    b.innerHTML = `<span class="spinner-sm"></span> Syncing...`;
    if (r) r.innerHTML = `<span class="spinner-sm"></span>`;
  } else {
    if (r) r.innerText = '↻';
    updateSyncBadge();
  }
}

window.onload = () => {
  const cached = localStorage.getItem(CACHE_KEY);
  if (cached && STATE.idToken) {
    STATE.data = JSON.parse(cached);
    bootUI(false);
  }
  if (STATE.idToken) refreshFromServer(true, !cached);
  else initGoogleButton();
};

async function refreshFromServer(checkPin = false, showOverlay = false) {
  if (showOverlay) setGlobalLoading(true, 'Loading data...');
  setSyncingState(true);
  try {
    const res = await api({ action: 'bootstrap' });
    setGlobalLoading(false);
    setSyncingState(false);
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

function sendOrQueue(payload, optimistic, showLoader = false) {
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
  if (showLoader) setGlobalLoading(true, 'Saving...');
  setSyncingState(true);
  api(payload).then(r => {
    setGlobalLoading(false);
    setSyncingState(false);
    if (r.status === 'ok') refreshFromServer(false, false);
    else alert(r.message);
  }).catch(() => { setGlobalLoading(false); setSyncingState(false); });
}

async function syncOfflineQueue() {
  const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  if (!q.length || !navigator.onLine) return;
  setSyncingState(true);
  const r = await api({ action: 'batchSync', queue: q });
  setSyncingState(false);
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

function submitComment(taskId) {
  const inp = document.getElementById('cmt_' + taskId);
  const text = (inp.value || '').trim();
  if (!text) return;
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const first = (STATE.data.user.Name || 'Member').split(' ')[0];
  sendOrQueue({ action: 'addTaskComment', taskId, commentText: text }, () => { t.Comments = t.Comments ? `${t.Comments} | [${first}]: ${text}` : `[${first}]: ${text}`; }, false);
}
function toggleAgreement(taskId, agreement) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  sendOrQueue({ action: 'toggleTaskAgreement', taskId, agreement }, () => { t.Agreement = agreement; }, false);
}
function toggleTaskDone(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const next = t.Status === 'Done' ? 'Pending' : 'Done';
  sendOrQueue({ action: 'saveTask', task: { Task_ID: taskId, Status: next } }, () => { t.Status = next; }, false);
}
function savePrjNotes(projectId) {
  const notes = document.getElementById('notesBox').value;
  const p = STATE.data.projects.find(x => x.Project_ID === projectId);
  sendOrQueue({ action: 'saveProjectNotes', projectId, notes }, () => { p.Notes = notes; }, true);
}
function toggleInvite(inviteId, status) {
  const inv = STATE.data.invitations.find(x => x.Invite_ID === inviteId);
  sendOrQueue({ action: 'toggleInvite', inviteId, status }, () => { inv.Status = status; inv.Given_By = STATE.data.user.Name; }, false);
}
function openTaskModal(defaultPrj = 'PRJ-01') {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Add Item</h3><select id="mPrj" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.projects.map(p => `<option value="${p.Project_ID}" ${p.Project_ID===defaultPrj?'selected':''}>${p.Project_Name}</option>`).join('')}</select><input id="mTitle" placeholder="Title" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="mWho" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.users.map(u => `<option value="${u.Name}">${u.Name}</option>`).join('')}</select><input id="mExt" placeholder="External helper (optional)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="mDate" type="date" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><textarea id="mNotes" rows="2" placeholder="Notes..." class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3"></textarea><button onclick="submitTask()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Save</button>`);
}
function submitTask() {
  const task = { Project_ID: document.getElementById('mPrj').value, Title: document.getElementById('mTitle').value.trim(), Assigned_To: document.getElementById('mWho').value, External_Helper: document.getElementById('mExt').value.trim(), Due_Date: document.getElementById('mDate').value, Notes: document.getElementById('mNotes').value.trim(), Agreement: 'Proposed' };
  if (!task.Title) return;
  closeModal();
  sendOrQueue({ action: 'saveTask', task }, () => STATE.data.tasks.unshift({ ...task, Task_ID: 'NEW', Status: 'Pending', Comments: '' }), true);
}
function openEditTaskModal(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Edit ${taskId}</h3><input id="eT" value="${t.Title}" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="eD" type="date" value="${String(t.Due_Date || '').slice(0, 10)}" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="eA" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option ${t.Agreement==='Draft'?'selected':''}>Draft</option><option ${t.Agreement==='Proposed'?'selected':''}>Proposed</option><option ${t.Agreement==='Agreed'?'selected':''}>Agreed</option><option ${t.Agreement==='Needs_Change'?'selected':''}>Needs_Change</option></select><select id="eS" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option ${t.Status==='Pending'?'selected':''}>Pending</option><option ${t.Status==='In Progress'?'selected':''}>In Progress</option><option ${t.Status==='Done'?'selected':''}>Done</option><option ${t.Status==='Cancelled'?'selected':''}>Cancelled</option></select><textarea id="eN" rows="2" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3">${t.Notes || ''}</textarea><button onclick="submitEditTask('${taskId}')" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Update</button>`);
}
function submitEditTask(taskId) {
  const t = STATE.data.tasks.find(x => x.Task_ID === taskId);
  const task = { Task_ID: taskId, Title: document.getElementById('eT').value.trim(), Due_Date: document.getElementById('eD').value, Agreement: document.getElementById('eA').value, Status: document.getElementById('eS').value, Notes: document.getElementById('eN').value.trim() };
  closeModal();
  sendOrQueue({ action: 'saveTask', task }, () => Object.assign(t, task), true);
}
function openNewProjectModal() {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">New Project</h3><input id="pN" placeholder="Project Name" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pD" type="date" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pB" type="number" placeholder="Budget (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="pDl" type="number" placeholder="Finalized Deal (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="submitNewProject()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Create</button>`);
}
function submitNewProject() {
  const project = { Project_Name: document.getElementById('pN').value.trim(), Deadline: document.getElementById('pD').value, Budget: Number(document.getElementById('pB').value || 0), Deal: Number(document.getElementById('pDl').value || 0) };
  if (!project.Project_Name) return;
  closeModal();
  sendOrQueue({ action: 'createProject', project }, null, true);
}
function openMoneyModal(pid) {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Record Entry</h3><select id="mPrj" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5">${STATE.data.projects.map(p => `<option value="${p.Project_ID}" ${p.Project_ID===pid?'selected':''}>${p.Project_Name}</option>`).join('')}</select><select id="mType" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option value="Paid">Paid</option><option value="Deal">Deal</option></select><input id="mVen" placeholder="Vendor Name" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="mAmt" type="number" placeholder="Amount (₹)" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="mMod" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option>UPI</option><option>Cash</option><option>Bank Transfer</option></select><input id="mFile" type="file" accept="image/*,application/pdf" class="w-full text-xs mb-3" /><button onclick="submitMoney()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Save</button>`);
}
function submitMoney() {
  const f = document.getElementById('mFile').files[0];
  const entry = { Project_ID: document.getElementById('mPrj').value, Type: document.getElementById('mType').value, Vendor: document.getElementById('mVen').value.trim(), Amount: Number(document.getElementById('mAmt').value || 0), Mode: document.getElementById('mMod').value };
  if (!entry.Vendor || !entry.Amount) return;
  if (f) {
    setGlobalLoading(true, 'Uploading...');
    const r = new FileReader();
    r.onload = e => { entry.receiptBase64 = e.target.result; entry.receiptMimeType = f.type; closeModal(); sendOrQueue({ action: 'saveMoney', entry }, null, true); };
    r.readAsDataURL(f);
  } else { closeModal(); sendOrQueue({ action: 'saveMoney', entry }, null, true); }
}
function openAddInviteModal() {
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Add Guest</h3><input id="iN" placeholder="Guest Name" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><input id="iA" placeholder="Village / City" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5" /><select id="iD" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-2.5"><option>Center</option><option>North</option><option>West</option><option>East</option><option>South</option><option>Outstation</option></select><input id="iC" type="number" value="1" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="submitInvite()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Add</button>`);
}
function submitInvite() {
  const invite = { Guest_Name: document.getElementById('iN').value.trim(), Area: document.getElementById('iA').value.trim(), Direction: document.getElementById('iD').value, Cards: Number(document.getElementById('iC').value || 1) };
  if (!invite.Guest_Name) return;
  closeModal();
  sendOrQueue({ action: 'addInvite', invite }, () => STATE.data.invitations.push({ ...invite, Invite_ID: 'NEW', Status: 'Pending' }), true);
}
function saveUser(email) {
  const target = { Email: email, Status: document.getElementById('st_' + email).value, Finance_Access: document.getElementById('fa_' + email).checked, Edit_Access: document.getElementById('ea_' + email).checked };
  sendOrQueue({ action: 'updateUser', target }, null, true);
}
function openPinSetup() {
  closeAllMenus();
  showModal(`<h3 class="text-base font-extrabold text-crimson mb-3">Set 4-Digit PIN</h3><input id="pBox" maxlength="4" inputmode="numeric" placeholder="4 digits" class="w-full px-3 py-2 text-sm border border-stone-200 rounded-xl mb-3" /><button onclick="savePin()" class="w-full py-2.5 rounded-xl bg-crimson text-white text-sm font-bold">Save</button>`);
}
function savePin() {
  const pin = document.getElementById('pBox').value.trim();
  closeModal();
  sendOrQueue({ action: 'updatePin', pin }, () => { STATE.data.user.PIN = pin; }, true);
}
async function askAI() {
  const inp = document.getElementById('aiQ'); const q = inp.value.trim(); if (!q) return; inp.value = '';
  STATE.chat.push({ role: 'user', text: q }, { role: 'ai', loading: true }); render();
  const res = await api({ action: 'askAI', question: q });
  STATE.chat.pop();
  if (res.status === 'ok') { STATE.data.user.AI_Limit = res.result.remaining; STATE.chat.push({ role: 'ai', text: res.result.answer }); }
  else STATE.chat.push({ role: 'ai', text: '⚠️ ' + res.message });
  render();
}
function printReport() { closeAllMenus(); window.print(); }
async function backupNow() {
  closeAllMenus();
  setGlobalLoading(true, 'Creating backup...');
  const r = await api({ action: 'backupNow' });
  setGlobalLoading(false);
  alert(r.status === 'ok' ? 'Backup saved: ' + r.result.name : r.message);
}
function showModal(h) { document.getElementById('modalContent').innerHTML = h; document.getElementById('modal').classList.remove('hidden'); }
function closeModal() { document.getElementById('modal').classList.add('hidden'); }
