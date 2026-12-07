function inr(n) {
  return (n === null || n === undefined) ? '—' : '₹' + Number(n).toLocaleString('en-IN');
}

function agreementBadge(ag) {
  const val = ag || 'Proposed';
  if (val === 'Agreed') return `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">✓ Agreed</span>`;
  if (val === 'Needs_Change') return `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">! Needs Change</span>`;
  return `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">${val}</span>`;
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

function renderProjectsTab(el) {
  const d = STATE.data, u = d.user;
  let html = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">Projects</h2>
      ${u.Role === 'Admin' ? `<button onclick="openNewProjectModal()" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow-sm">+ Project</button>` : ''}
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
  `;
  d.projects.forEach(p => {
    const pTasks = d.tasks.filter(t => t.Project_ID === p.Project_ID);
    const agreedCount = pTasks.filter(t => t.Agreement === 'Agreed').length;
    html += `
      <div onclick="STATE.selectedProjectId='${p.Project_ID}';render()" class="bg-white border border-stone-200 hover:border-crimson/40 rounded-2xl p-4 shadow-sm cursor-pointer transition flex flex-col justify-between">
        <div>
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="text-[11px] font-bold text-crimson uppercase tracking-wide">${p.Project_ID}</span>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-gold border border-gold/20">${pTasks.length} Tasks • ${agreedCount} Agreed</span>
          </div>
          <div class="text-base font-bold text-stone-900 mb-1">${p.Project_Name}</div>
          <div class="text-xs text-stone-500">📅 ${String(p.Deadline || '').slice(0, 10) || 'TBD'}</div>
        </div>
        ${u.Finance_Access ? `
          <div class="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs">
            <span class="text-stone-500">Deal: <strong class="text-stone-800">${inr(p.Deal)}</strong></span>
            <span class="text-emerald-700">Paid: <strong>${inr(p.Paid)}</strong></span>
            <span class="text-crimson">Due: <strong>${inr(p.Balance)}</strong></span>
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
  let html = `
    <div class="flex items-center justify-between mb-3">
      <button onclick="STATE.selectedProjectId=null;render()" class="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-bold text-stone-700">← Back</button>
      ${u.Edit_Access ? `<button onclick="openTaskModal('${p.Project_ID}')" class="px-3.5 py-1.5 rounded-xl bg-crimson text-white text-xs font-bold">+ Task</button>` : ''}
    </div>
    <div class="bg-white border border-stone-200 rounded-2xl p-4 shadow-sm mb-3">
      <div class="text-[11px] font-bold text-crimson uppercase">${p.Project_ID}</div>
      <h2 class="text-lg font-extrabold text-stone-900 mt-0.5">${p.Project_Name}</h2>
      <div class="text-xs text-stone-500 mt-1">📅 ${String(p.Deadline || '').slice(0, 10) || 'TBD'} • ${p.Progress || '0/0'}</div>
      <div class="mt-3">
        <div class="flex items-center justify-between mb-1">
          <span class="text-xs font-bold text-stone-700">Notes</span>
          ${u.Edit_Access ? `<button onclick="savePrjNotes('${p.Project_ID}')" class="px-2.5 py-1 rounded-lg bg-crimsonSoft text-crimson text-xs font-bold">Save</button>` : ''}
        </div>
        <textarea id="notesBox" ${u.Edit_Access ? '' : 'readonly'} rows="2" class="w-full px-3 py-2 text-xs border border-stone-200 rounded-xl bg-ivory focus:outline-none focus:border-crimson">${p.Notes || ''}</textarea>
      </div>
    </div>
    <div class="space-y-2.5">${pTasks.length ? pTasks.map(t => renderCollaborativeTaskCard(t, u)).join('') : `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">No tasks yet.</div>`}</div>
  `;
  el.innerHTML = html;
}

function renderDateTimelineTab(el) {
  const d = STATE.data, u = d.user;
  const sorted = [...d.tasks].sort((a, b) => String(a.Due_Date || '9999-12-31').localeCompare(String(b.Due_Date || '9999-12-31')));
  let html = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">By Date</h2>
      ${u.Edit_Access ? `<button onclick="openTaskModal()" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow-sm">+ Item</button>` : ''}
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
    const dt = String(t.Due_Date || '').slice(0, 10) || 'TBD';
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
      <div><div class="text-[11px] font-bold uppercase tracking-wider text-crimson">Agreed Schedule</div><div class="text-lg font-extrabold text-stone-900 mt-0.5">${agreedList.length} Finalized</div></div>
      <button onclick="printReport()" class="no-print px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold shadow">📄 Print / PDF</button>
    </div>
  `;
  if (!agreedList.length) {
    html += `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">No items marked Agreed yet.</div>`;
  } else {
    html += `<div class="space-y-2.5">` + agreedList.map(t => `
      <div class="bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800">📅 ${String(t.Due_Date || '').slice(0, 10) || 'TBD'}</span>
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
  const waText = encodeURIComponent(`Vivah 2026 (${String(t.Due_Date || '').slice(0,10) || 'TBD'}): *${t.Title}* | ${t.Agreement || 'Proposed'} | ${who}`);
  return `
    <div class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-sm">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm font-bold text-stone-900 ${isDone ? 'line-through text-stone-400' : ''}">${t.Title}</div>
          <div class="text-[11px] text-stone-500 mt-0.5"><span class="font-semibold text-crimson">${t.Project_ID}</span> • 📅 ${String(t.Due_Date || '').slice(0, 10) || 'TBD'} • 👤 ${who}</div>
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
          ${ok ? `<div class="text-[11px] text-emerald-700 mt-0.5">✓ ${i.Given_By || ''} ${String(i.Given_At || '').slice(0, 16)}</div>` : ''}
        </div>
        ${u.Edit_Access ? `<button onclick="toggleInvite('${i.Invite_ID}','${ok?'Pending':'Delivered'}')" class="px-3 py-1.5 rounded-xl text-xs font-bold ${ok?'border border-stone-200 text-stone-700':'bg-crimson text-white'}">${ok?'✓ Given':'Mark Given'}</button>` : `<span class="px-2 py-0.5 rounded-full text-xs font-bold ${ok?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800'}">${i.Status}</span>`}
      </div>
    `;
  });
  el.innerHTML = html + `</div>`;
}

function renderAiTab(el) {
  const u = STATE.data.user;
  if (u.AI_Limit <= 0 && u.Role !== 'Admin') { el.innerHTML = `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500">🔒 AI Assistant disabled.</div>`; return; }
  el.innerHTML = `
    <div class="bg-white border border-stone-200 rounded-2xl p-3.5 mb-3 flex items-center justify-between">
      <span class="text-sm font-extrabold text-crimson">✨ AI Helper</span>
      <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-goldSoft text-gold">${u.AI_Limit}/day</span>
    </div>
    <div class="space-y-2.5 max-h-[55vh] overflow-y-auto mb-3">
      <div class="bg-white border border-stone-200 rounded-2xl p-3 text-xs text-stone-700 max-w-[88%]">Namaste ${u.Name.split(' ')[0]}! Ask about dates, tasks, comments, or invitations.</div>
      ${STATE.chat.map(m => m.loading ? `<div class="bg-white border border-stone-200 rounded-2xl p-3 text-xs text-stone-500 inline-flex items-center gap-2"><span class="spinner-sm"></span><span>Checking...</span></div>` : `<div class="${m.role==='user'?'bg-crimson text-white ml-auto':'bg-white border border-stone-200 text-stone-800'} rounded-2xl p-3 text-xs leading-relaxed max-w-[88%]">${m.text.replace(/\n/g, '<br/>')}</div>`).join('')}
    </div>
    <div class="flex gap-2">
      <input id="aiQ" placeholder="Ask a question..." class="flex-1 px-3 py-2.5 text-sm bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') askAI()" />
      <button onclick="askAI()" class="px-4 py-2.5 rounded-xl bg-crimson text-white text-xs font-bold">Send</button>
    </div>
  `;
}

function renderFinanceTab(el) {
  const list = STATE.data.money || [];
  el.innerHTML = `
    <div class="flex items-center justify-between mb-3">
      <h2 class="text-lg font-extrabold text-stone-900">Money Ledger (${list.length})</h2>
      <button onclick="openMoneyModal('PRJ-01')" class="px-3.5 py-2 rounded-xl bg-crimson text-white text-xs font-bold">+ Entry</button>
    </div>
    <div class="space-y-2.5">${list.map(m => `<div class="bg-white border border-stone-200 rounded-2xl p-3.5 shadow-sm"><div class="flex items-center justify-between font-bold text-sm"><span>${m.Vendor}</span><span class="text-emerald-700">${inr(m.Amount)}</span></div><div class="text-xs text-stone-500 mt-1">${m.Project_ID} • ${m.Type} (${m.Mode}) • ${String(m.Date || '').slice(0, 10)} • ${m.Paid_By}</div>${m.Receipt_URL ? `<a href="${m.Receipt_URL}" target="_blank" class="mt-2 inline-block px-2.5 py-1 rounded-lg border border-stone-200 text-xs font-semibold text-crimson">🧾 Receipt</a>` : ''}</div>`).join('')}</div>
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
    <div class="space-y-2">${logs.map(l => `<div class="bg-white border border-stone-200 rounded-2xl p-3 text-xs"><div class="flex justify-between text-stone-400"><strong>${l.User}</strong><span>${String(l.Timestamp || '').slice(0, 16)}</span></div><div class="text-stone-800 mt-1">[${l.Category}] ${l.Details}</div></div>`).join('')}</div>
  `;
}
