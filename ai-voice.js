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

function formatChatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  let hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${dd}/${mm}/${yyyy}, ${String(hours).padStart(2, '0')}:${mins} ${ampm}`;
}

function formatAiAnswer(raw) {
  if (!raw) return '';
  const clean = String(raw)
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean.replace(/\n/g, '<br/>');
}

function autoResizeChatInput(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 104) + 'px';
}

function renderAiTab(el) {
  const u = STATE.data.user;
  if (u.AI_Limit <= 0 && u.Role !== 'Admin') {
    el.innerHTML = `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500 flex items-center justify-center gap-2">${ICONS.lock}<span>AI Assistant disabled.</span></div>`;
    return;
  }

  if (!STATE.chat || !STATE.chat.length) {
    STATE.chat = loadLocalChatHistory();
  }

  el.innerHTML = `
    <div class="flex flex-col h-[calc(100vh-146px)] md:h-[calc(100vh-104px)] min-h-[420px]">
      <div class="bg-white border border-stone-200 rounded-2xl px-3.5 py-2.5 mb-2.5 flex items-center justify-between shadow-xs shrink-0">
        <div class="flex items-center gap-2.5">
          <span class="w-8 h-8 rounded-full bg-crimsonSoft text-crimson flex items-center justify-center">${ICONS.sparkles}</span>
          <div>
            <div class="text-sm font-extrabold text-stone-900">Vivah Assistant</div>
            <div class="text-[11px] text-emerald-700 font-semibold">${IS_LISTENING ? 'Listening...' : 'Saved locally (30 days)'}</div>
          </div>
        </div>
        <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-goldSoft text-gold">${u.AI_Limit} left</span>
      </div>

      <div id="aiChatBox" class="no-scrollbar flex-1 bg-[#EFEAE2]/65 border border-stone-200 rounded-2xl p-3.5 space-y-3 overflow-y-auto mb-2.5">
        <div class="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs text-stone-800 max-w-[88%] leading-relaxed shadow-2xs">
          <div>Namaste ${u.Name.split(' ')[0]}. Ask about dates, agreed tasks, comments, or invitations.</div>
          <div class="text-[10px] text-stone-400 mt-1 text-right">${formatChatTime(Date.now())}</div>
        </div>

        ${STATE.chat.map(m => {
          if (m.loading) {
            return `<div class="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs text-stone-500 inline-flex items-center gap-2"><span class="spinner-sm"></span><span>Typing...</span></div>`;
          }
          if (m.role === 'user') {
            return `
              <div class="bg-crimson text-white rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs leading-relaxed max-w-[85%] ml-auto shadow-2xs">
                <div>${m.text}</div>
                <div class="text-[10px] text-rose-100/90 mt-1 text-right">${formatChatTime(m.ts)}</div>
              </div>
            `;
          }
          return `
            <div class="bg-white border border-stone-200 text-stone-800 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs leading-relaxed max-w-[90%] shadow-2xs">
              <div>${formatAiAnswer(m.text)}</div>
              <div class="text-[10px] text-stone-400 mt-1 text-right">${formatChatTime(m.ts)}</div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="shrink-0 bg-white border border-stone-200 rounded-2xl p-2 shadow-sm">
        <div id="voiceBanner" class="${IS_LISTENING ? '' : 'hidden'} mb-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="spinner-sm"></span>
            <span class="text-xs font-bold text-crimson truncate">Listening... Speak clearly</span>
          </div>
          <button onclick="stopVoiceListening()" class="px-3 py-1 rounded-lg bg-crimson text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer">
            ${ICONS.stop}<span>Stop</span>
          </button>
        </div>

        <div class="flex items-end gap-2">
          <button onclick="toggleVoiceInput()" title="Voice Input" class="w-10 h-10 rounded-full ${IS_LISTENING ? 'bg-crimson text-white border-crimson' : 'bg-ivory text-stone-700 border-stone-200 hover:border-crimson'} border flex items-center justify-center shrink-0 cursor-pointer">
            ${IS_LISTENING ? ICONS.stop : ICONS.mic}
          </button>
          <textarea id="aiQ" rows="2" oninput="autoResizeChatInput(this)" placeholder="Type or speak (up to 4 lines)..." class="chat-textarea flex-1 px-3.5 py-2 text-sm bg-ivory border border-stone-200 rounded-2xl focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter' && !event.shiftKey){ event.preventDefault(); askAI(); }"></textarea>
          <button onclick="askAI()" class="h-10 px-4 rounded-full bg-crimson text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer">${ICONS.send}<span>Send</span></button>
        </div>
      </div>
    </div>
  `;

  const inp = document.getElementById('aiQ');
  autoResizeChatInput(inp);
  const box = document.getElementById('aiChatBox');
  if (box) box.scrollTop = box.scrollHeight;
}

function toggleVoiceInput() {
  if (IS_LISTENING) {
    stopVoiceListening();
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert('Voice recognition is not supported in this browser.');

  const inp = document.getElementById('aiQ');
  const existingText = inp ? inp.value.trim() : '';

  VOICE_REC = new SR();
  VOICE_REC.lang = 'hi-IN';
  VOICE_REC.interimResults = true;
  VOICE_REC.continuous = true;

  IS_LISTENING = true;
  render();
  const nextBox = document.getElementById('aiQ');
  if (nextBox && existingText) { nextBox.value = existingText; autoResizeChatInput(nextBox); }

  VOICE_REC.onresult = (e) => {
    let transcript = '';
    for (let i = 0; i < e.results.length; i++) {
      transcript += e.results[i][0].transcript + ' ';
    }
    const combined = [existingText, transcript.trim()].filter(Boolean).join(' ').trim();
    const box = document.getElementById('aiQ');
    if (box) { box.value = combined; autoResizeChatInput(box); }
  };

  VOICE_REC.onerror = () => {
    stopVoiceListening();
  };

  VOICE_REC.onend = () => {
    if (!IS_LISTENING) return;
    stopVoiceListening();
  };

  try {
    VOICE_REC.start();
  } catch (err) {
    IS_LISTENING = false;
  }
}

function stopVoiceListening() {
  const inp = document.getElementById('aiQ');
  const capturedText = inp ? inp.value.trim() : '';
  IS_LISTENING = false;
  if (VOICE_REC) {
    try { VOICE_REC.stop(); } catch (e) {}
    VOICE_REC = null;
  }
  if (STATE.nav === 'ai' && !STATE.selectedProjectId) {
    renderAiTab(document.getElementById('mainView'));
    const nextInp = document.getElementById('aiQ');
    if (nextInp) {
      if (capturedText) nextInp.value = capturedText;
      autoResizeChatInput(nextInp);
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
  autoResizeChatInput(inp);

  STATE.busy = true;
  saveLocalChatMessage({ role: 'user', text: q, ts: Date.now() });
  STATE.chat.push({ role: 'ai', loading: true, ts: Date.now() });
  render();

  try {
    const res = await api({ action: 'askAI', question: q });
    STATE.chat.pop();
    if (res.status === 'ok') {
      STATE.data.user.AI_Limit = res.result.remaining;
      saveLocalChatMessage({ role: 'ai', text: res.result.answer, ts: Date.now() });
    } else {
      saveLocalChatMessage({ role: 'ai', text: res.message || 'Could not process request.', ts: Date.now() });
    }
  } catch (e) {
    STATE.chat.pop();
    saveLocalChatMessage({ role: 'ai', text: 'Network error. Please try again.', ts: Date.now() });
  }
  STATE.busy = false;
  render();
}
