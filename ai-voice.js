let VOICE_REC = null;
let IS_LISTENING = false;
const CHAT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

function getChatStorageKey() {
  const email = (STATE.data && STATE.data.user && STATE.data.user.Email) ? STATE.data.user.Email.toLowerCase() : 'guest';
  return `vivah_chat_30d_${email}`;
}

function loadLocalChatHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(getChatStorageKey()) || '[]');
    const valid = Array.isArray(raw) ? raw.filter(m => m && m.ts && (Date.now() - m.ts) <= CHAT_RETENTION_MS) : [];
    localStorage.setItem(getChatStorageKey(), JSON.stringify(valid));
    return valid;
  } catch (e) {
    return [];
  }
}

function saveLocalChatMessage(msg) {
  const entry = { ...msg, ts: msg.ts || Date.now() };
  const list = loadLocalChatHistory();
  list.push(entry);
  localStorage.setItem(getChatStorageKey(), JSON.stringify(list));
  STATE.chat = list;
}

function clearLocalAiChat() {
  localStorage.removeItem(getChatStorageKey());
  STATE.chat = [];
  render();
}

function formatOnlyTime(ts) {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  let hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${String(hours).padStart(2, '0')}:${mins} ${ampm}`;
}

function formatDayDivider(ts) {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return STATE.lang === 'HI' ? 'आज' : 'Today';
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function formatAiAnswer(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replace(/\n/g, '<br/>');
}

function handleAiComposerInput(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 104) + 'px';
  updateMicOrSendButton();
}

function updateMicOrSendButton() {
  const inp = document.getElementById('aiQ');
  const btn = document.getElementById('aiActionBtn');
  if (!inp || !btn) return;
  const hasText = inp.value.trim().length > 0;
  if (IS_LISTENING) {
    btn.className = 'w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0 cursor-pointer shadow-sm';
    btn.innerHTML = ICONS.stop;
    btn.onclick = stopVoiceListening;
  } else if (hasText) {
    btn.className = 'w-10 h-10 rounded-full bg-crimson text-white flex items-center justify-center shrink-0 cursor-pointer shadow-sm';
    btn.innerHTML = ICONS.send;
    btn.onclick = askAI;
  } else {
    btn.className = 'w-10 h-10 rounded-full bg-crimson text-white flex items-center justify-center shrink-0 cursor-pointer shadow-sm';
    btn.innerHTML = ICONS.mic;
    btn.onclick = toggleVoiceInput;
  }
}

function renderAiTab(el) {
  const u = STATE.data.user;
  const rem = u.Remaining_Credits !== undefined ? u.Remaining_Credits : u.AI_Limit;
  if (rem <= 0 && String(u.Role || '').toLowerCase() !== 'admin') {
    el.innerHTML = `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500 flex items-center justify-center gap-2">${ICONS.lock}<span>आज का AI क्रेडिट समाप्त हो गया है।</span></div>`;
    return;
  }

  if (!STATE.chat || !STATE.chat.length) {
    STATE.chat = loadLocalChatHistory();
  }

  let lastDayLabel = '';
  const bubblesHtml = STATE.chat.map(m => {
    if (m.loading) {
      return `<div class="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-3.5 py-2 text-xs text-stone-500 inline-flex items-center gap-2"><span class="spinner-sm"></span><span>सोच रहा है...</span></div>`;
    }
    const dayLabel = formatDayDivider(m.ts);
    let divider = '';
    if (dayLabel && dayLabel !== lastDayLabel) {
      lastDayLabel = dayLabel;
      divider = `<div class="text-center my-2"><span class="px-3 py-0.5 rounded-full bg-white/90 border border-stone-200 text-[10px] font-bold text-stone-500 shadow-2xs">${dayLabel}</span></div>`;
    }
    if (m.role === 'user') {
      return `${divider}
        <div class="bg-[#DCF8C6] border border-emerald-200/70 text-stone-900 rounded-2xl rounded-tr-sm px-3.5 py-2 text-xs leading-relaxed max-w-[84%] ml-auto shadow-2xs">
          <div>${m.text}</div>
          <div class="text-[10px] text-stone-500 mt-0.5 text-right">${formatOnlyTime(m.ts)}</div>
        </div>
      `;
    }
    return `${divider}
      <div class="bg-white border border-stone-200 text-stone-800 rounded-2xl rounded-tl-sm px-3.5 py-2 text-xs leading-relaxed max-w-[88%] shadow-2xs">
        <div>${formatAiAnswer(m.text)}</div>
        <div class="text-[10px] text-stone-400 mt-0.5 text-right">${formatOnlyTime(m.ts)}</div>
      </div>
    `;
  }).join('');

  el.innerHTML = `
    <div class="flex flex-col h-[calc(100vh-146px)] md:h-[calc(100vh-104px)] min-h-[420px]">
      <div class="bg-white border border-stone-200 rounded-2xl px-3.5 py-2.5 mb-2 flex items-center justify-between shadow-2xs shrink-0">
        <div class="flex items-center gap-2.5">
          <span class="w-8 h-8 rounded-full bg-crimsonSoft text-crimson flex items-center justify-center">${ICONS.sparkles}</span>
          <div>
            <div class="text-sm font-extrabold text-stone-900">${tStr('aiHelper')}</div>
            <div class="text-[11px] text-emerald-700 font-semibold">${IS_LISTENING ? 'सुन रहा है...' : 'ऑनलाइन'}</div>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-goldSoft text-gold">${rem} शेष</span>
          ${STATE.chat.length ? `<button onclick="clearLocalAiChat()" class="px-2.5 py-1 rounded-lg border border-stone-200 text-[11px] font-bold text-stone-600 hover:bg-stone-50 cursor-pointer">${tStr('clearChat')}</button>` : ''}
        </div>
      </div>

      <div id="aiChatBox" class="no-scrollbar flex-1 bg-[#EFEAE2]/75 border border-stone-200 rounded-2xl p-3 space-y-2 overflow-y-auto mb-2">
        <div class="text-center my-1"><span class="px-3 py-0.5 rounded-full bg-white/90 border border-stone-200 text-[10px] font-bold text-stone-500">${formatDayDivider(Date.now())}</span></div>
        <div class="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-3.5 py-2 text-xs text-stone-800 max-w-[88%] leading-relaxed shadow-2xs">
          <div>नमस्ते ${u.Name.split(' ')[0]}! शादी के काम, तारीख या निमंत्रण के बारे में पूछें।</div>
          <div class="text-[10px] text-stone-400 mt-0.5 text-right">${formatOnlyTime(Date.now())}</div>
        </div>
        ${bubblesHtml}
      </div>

      <div class="shrink-0 bg-white border border-stone-200 rounded-2xl p-2 shadow-sm">
        <div id="voiceBanner" class="${IS_LISTENING ? '' : 'hidden'} mb-2 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="spinner-sm"></span>
            <span class="text-xs font-bold text-crimson truncate">सुन रहा है... बोलिए</span>
          </div>
          <button onclick="stopVoiceListening()" class="px-2.5 py-1 rounded-lg bg-crimson text-white text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer">
            ${ICONS.stop}<span>रुकें</span>
          </button>
        </div>

        <div class="flex items-end gap-2">
          <textarea id="aiQ" rows="1" oninput="handleAiComposerInput(this)" placeholder="${tStr('typeOrSpeak')}" class="chat-textarea flex-1 px-3.5 py-2 text-sm bg-ivory border border-stone-200 rounded-2xl focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter' && !event.shiftKey){ event.preventDefault(); askAI(); }"></textarea>
          <button id="aiActionBtn" onclick="toggleVoiceInput()" class="w-10 h-10 rounded-full bg-crimson text-white flex items-center justify-center shrink-0 cursor-pointer shadow-sm">${ICONS.mic}</button>
        </div>
      </div>
    </div>
  `;

  updateMicOrSendButton();
  const box = document.getElementById('aiChatBox');
  if (box) box.scrollTop = box.scrollHeight;
}

function toggleVoiceInput() {
  if (IS_LISTENING) { stopVoiceListening(); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert('इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है।');

  const inp = document.getElementById('aiQ');
  const existingText = inp ? inp.value.trim() : '';

  VOICE_REC = new SR();
  VOICE_REC.lang = 'hi-IN';
  VOICE_REC.interimResults = true;
  VOICE_REC.continuous = true;

  IS_LISTENING = true;
  render();
  const nextBox = document.getElementById('aiQ');
  if (nextBox && existingText) { nextBox.value = existingText; handleAiComposerInput(nextBox); }

  VOICE_REC.onresult = (e) => {
    let transcript = '';
    for (let i = 0; i < e.results.length; i++) transcript += e.results[i][0].transcript + ' ';
    const combined = [existingText, transcript.trim()].filter(Boolean).join(' ').trim();
    const box = document.getElementById('aiQ');
    if (box) { box.value = combined; handleAiComposerInput(box); }
  };

  VOICE_REC.onerror = () => stopVoiceListening();
  VOICE_REC.onend = () => { if (IS_LISTENING) stopVoiceListening(); };

  try { VOICE_REC.start(); } catch (err) { IS_LISTENING = false; }
}

function stopVoiceListening() {
  const inp = document.getElementById('aiQ');
  const capturedText = inp ? inp.value.trim() : '';
  IS_LISTENING = false;
  if (VOICE_REC) { try { VOICE_REC.stop(); } catch (e) {} VOICE_REC = null; }
  if (STATE.nav === 'ai' && !STATE.selectedProjectId) {
    renderAiTab(document.getElementById('mainView'));
    const nextInp = document.getElementById('aiQ');
    if (nextInp) {
      if (capturedText) nextInp.value = capturedText;
      handleAiComposerInput(nextInp);
      nextInp.focus();
    }
  }
}

async function askAI() {
  if (IS_LISTENING) stopVoiceListening();
  const inp = document.getElementById('aiQ');
  const q = inp ? inp.value.trim() : '';
  if (!q || STATE.busy) return;
  inp.value = '';
  handleAiComposerInput(inp);

  STATE.busy = true;
  saveLocalChatMessage({ role: 'user', text: q, ts: Date.now() });
  STATE.chat.push({ role: 'ai', loading: true, ts: Date.now() });
  render();

  try {
    const res = await api({ action: 'askAI', question: q });
    STATE.chat.pop();
    if (res.status === 'ok') {
      STATE.data.user.Remaining_Credits = res.result.remaining;
      STATE.data.user.Used_Today = res.result.usedToday;
      STATE.data.user.Tokens_Used = res.result.tokensUsed;
      localStorage.setItem(CACHE_KEY, JSON.stringify(STATE.data));
      saveLocalChatMessage({ role: 'ai', text: res.result.answer, ts: Date.now() });
    } else {
      saveLocalChatMessage({ role: 'ai', text: res.message || 'त्रुटि हुई।', ts: Date.now() });
    }
  } catch (e) {
    STATE.chat.pop();
    saveLocalChatMessage({ role: 'ai', text: 'नेटवर्क त्रुटि। पुनः प्रयास करें।', ts: Date.now() });
  }
  STATE.busy = false;
  render();
}

// FAMILY GROUP CHAT TAB (WhatsApp style with Google DP, Name, Unread counter & AI updates)
function getUnreadGroupCount() {
  const msgs = (STATE.data && STATE.data.groupChat) || [];
  if (!msgs.length) return 0;
  const lastSeenId = localStorage.getItem('vivah_last_seen_msg') || '';
  if (!lastSeenId) return msgs.length;
  const idx = msgs.findIndex(m => m.Msg_ID === lastSeenId);
  return idx === -1 ? msgs.length : Math.max(0, msgs.length - 1 - idx);
}

function markGroupChatRead() {
  const msgs = (STATE.data && STATE.data.groupChat) || [];
  if (msgs.length) {
    localStorage.setItem('vivah_last_seen_msg', msgs[msgs.length - 1].Msg_ID);
  }
  updateUnreadBadges();
}

function updateUnreadBadges() {
  const count = STATE.nav === 'group' ? 0 : getUnreadGroupCount();
  ['badgeGroupDrawer', 'badgeGroupTab'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerText = count;
    el.classList.toggle('hidden', count <= 0);
  });
}

function renderGroupChatTab(el) {
  const u = STATE.data.user;
  const msgs = STATE.data.groupChat || [];
  markGroupChatRead();

  let lastDay = '';
  const listHtml = msgs.map(m => {
    const isMe = String(m.Sender_Email || '').toLowerCase() === String(u.Email || '').toLowerCase();
    const isAi = m.Sender_Role === 'AI' || m.Type === 'AI_Update' || m.Type === 'System';
    const dayLabel = formatDayDivider(m.Timestamp);
    let divider = '';
    if (dayLabel && dayLabel !== lastDay) {
      lastDay = dayLabel;
      divider = `<div class="text-center my-2"><span class="px-3 py-0.5 rounded-full bg-white/90 border border-stone-200 text-[10px] font-bold text-stone-500">${dayLabel}</span></div>`;
    }
    const init = (m.Sender_Name || 'S').charAt(0).toUpperCase();
    const dpHtml = m.Sender_DP
      ? `<img src="${m.Sender_DP}" class="w-7 h-7 rounded-full object-cover border border-gold shrink-0" />`
      : `<span class="w-7 h-7 rounded-full ${isAi ? 'bg-goldSoft text-gold' : 'bg-crimsonSoft text-crimson'} text-xs font-extrabold flex items-center justify-center shrink-0">${init}</span>`;

    if (isMe) {
      return `${divider}
        <div class="flex flex-col items-end">
          <div class="bg-[#DCF8C6] border border-emerald-200/70 text-stone-900 rounded-2xl rounded-tr-sm px-3.5 py-2 text-xs leading-relaxed max-w-[84%] shadow-2xs">
            <div>${String(m.Message || '').replace(/\n/g, '<br/>')}</div>
            <div class="text-[10px] text-stone-500 mt-0.5 text-right">${formatOnlyTime(m.Timestamp)}</div>
          </div>
        </div>
      `;
    }

    return `${divider}
      <div class="flex items-start gap-2 max-w-[88%]">
        ${dpHtml}
        <div class="${isAi ? 'bg-amber-50/95 border-amber-200' : 'bg-white border-stone-200'} border rounded-2xl rounded-tl-sm px-3 py-2 text-xs leading-relaxed shadow-2xs min-w-0">
          <div class="text-[11px] font-extrabold ${isAi ? 'text-gold' : 'text-crimson'} mb-0.5">${m.Sender_Name}</div>
          <div class="text-stone-800">${String(m.Message || '').replace(/\n/g, '<br/>')}</div>
          <div class="text-[10px] text-stone-400 mt-0.5 text-right">${formatOnlyTime(m.Timestamp)}</div>
        </div>
      </div>
    `;
  }).join('');

  el.innerHTML = `
    <div class="flex flex-col h-[calc(100vh-146px)] md:h-[calc(100vh-104px)] min-h-[420px]">
      <div class="bg-white border border-stone-200 rounded-2xl px-3.5 py-2.5 mb-2 flex items-center justify-between shadow-2xs shrink-0">
        <div>
          <div class="text-sm font-extrabold text-stone-900">${tStr('groupChat')}</div>
          <div class="text-[11px] text-stone-500">सभी सदस्यों की सामूहिक चर्चा</div>
        </div>
        ${String(u.Role || '').toLowerCase() === 'admin' ? `<button onclick="triggerAiGroupUpdate()" class="px-3 py-1.5 rounded-xl bg-goldSoft text-gold text-xs font-bold cursor-pointer">${tStr('aiRemindGroup')}</button>` : ''}
      </div>

      <div id="groupChatBox" class="no-scrollbar flex-1 bg-[#EFEAE2]/75 border border-stone-200 rounded-2xl p-3 space-y-2.5 overflow-y-auto mb-2">
        ${listHtml || `<div class="text-center text-xs text-stone-500 py-8">अभी कोई संदेश नहीं है।</div>`}
      </div>

      <div class="shrink-0 bg-white border border-stone-200 rounded-2xl p-2 shadow-sm flex items-center gap-2">
        <input id="grpInput" placeholder="${tStr('groupPlaceholder')}" class="flex-1 px-3.5 py-2 text-sm bg-ivory border border-stone-200 rounded-full focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') sendGroupChatMsg()" />
        <button onclick="sendGroupChatMsg()" class="w-10 h-10 rounded-full bg-crimson text-white flex items-center justify-center shrink-0 cursor-pointer shadow-sm">${ICONS.send}</button>
      </div>
    </div>
  `;

  const box = document.getElementById('groupChatBox');
  if (box) box.scrollTop = box.scrollHeight;
}

function sendGroupChatMsg() {
  const inp = document.getElementById('grpInput');
  const text = (inp && inp.value || '').trim();
  if (!text) return;
  inp.value = '';
  const u = STATE.data.user;
  const optimisticMsg = {
    Msg_ID: 'NEW_' + Date.now(),
    Timestamp: new Date().toISOString(),
    Sender_Email: u.Email,
    Sender_Name: u.Name,
    Sender_DP: u.picture || '',
    Sender_Role: u.Role || 'Member',
    Message: text,
    Type: 'Text'
  };
  STATE.data.groupChat = [...(STATE.data.groupChat || []), optimisticMsg];
  markGroupChatRead();
  localStorage.setItem(CACHE_KEY, JSON.stringify(STATE.data));
  render();

  api({ action: 'sendGroupMsg', message: text }).then(r => {
    if (r.status === 'ok' && r.result && r.result.messages) {
      STATE.data.groupChat = r.result.messages;
      markGroupChatRead();
      localStorage.setItem(CACHE_KEY, JSON.stringify(STATE.data));
      if (STATE.nav === 'group') render();
    }
  }).catch(() => {});
}

function triggerAiGroupUpdate() {
  setSyncingState(true);
  api({ action: 'postAiToGroup' }).then(r => {
    setSyncingState(false);
    if (r.status === 'ok' && r.result && r.result.messages) {
      STATE.data.groupChat = r.result.messages;
      markGroupChatRead();
      localStorage.setItem(CACHE_KEY, JSON.stringify(STATE.data));
      render();
    }
  }).catch(() => setSyncingState(false));
}
