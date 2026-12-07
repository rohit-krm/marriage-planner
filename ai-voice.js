let VOICE_REC = null;
let IS_LISTENING = false;

function formatAiAnswer(raw) {
  if (!raw) return '';
  const clean = String(raw)
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean.replace(/\n/g, '<br/>');
}

function renderAiTab(el) {
  const u = STATE.data.user;
  if (u.AI_Limit <= 0 && u.Role !== 'Admin') {
    el.innerHTML = `<div class="bg-white border border-stone-200 rounded-2xl p-6 text-center text-xs text-stone-500 flex items-center justify-center gap-2">${ICONS.lock}<span>AI Assistant disabled.</span></div>`;
    return;
  }

  el.innerHTML = `
    <div class="bg-white border border-stone-200 rounded-2xl p-3.5 mb-3 flex items-center justify-between shadow-sm">
      <div class="flex items-center gap-2.5">
        <span class="w-8 h-8 rounded-full bg-crimsonSoft text-crimson flex items-center justify-center">${ICONS.sparkles}</span>
        <div>
          <div class="text-sm font-extrabold text-stone-900">Vivah Assistant</div>
          <div class="text-[11px] text-emerald-700 font-semibold">${IS_LISTENING ? 'Listening...' : 'Online'}</div>
        </div>
      </div>
      <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-goldSoft text-gold">${u.AI_Limit} left today</span>
    </div>

    <div id="aiChatBox" class="bg-[#EFEAE2]/65 border border-stone-200 rounded-2xl p-3.5 space-y-2.5 max-h-[52vh] overflow-y-auto mb-3">
      <div class="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs text-stone-800 max-w-[88%] leading-relaxed">
        Namaste ${u.Name.split(' ')[0]}. Ask about dates, agreed tasks, comments, or invitations.
      </div>
      ${STATE.chat.map(m => {
        if (m.loading) {
          return `<div class="bg-white border border-stone-200 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs text-stone-500 inline-flex items-center gap-2"><span class="spinner-sm"></span><span>Typing...</span></div>`;
        }
        if (m.role === 'user') {
          return `<div class="bg-crimson text-white rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs leading-relaxed max-w-[85%] ml-auto">${m.text}</div>`;
        }
        return `<div class="bg-white border border-stone-200 text-stone-800 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs leading-relaxed max-w-[90%]">${formatAiAnswer(m.text)}</div>`;
      }).join('')}
    </div>

    <div id="voiceBanner" class="${IS_LISTENING ? '' : 'hidden'} mb-2.5 px-3.5 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="spinner-sm"></span>
        <span class="text-xs font-bold text-crimson truncate">Listening... Speak now</span>
      </div>
      <button onclick="stopVoiceListening()" class="px-3 py-1 rounded-xl bg-crimson text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer">
        ${ICONS.stop}<span>Stop</span>
      </button>
    </div>

    <div class="flex items-center gap-2">
      <button onclick="toggleVoiceInput()" title="Voice Input" class="w-10 h-10 rounded-full ${IS_LISTENING ? 'bg-crimson text-white border-crimson' : 'bg-white text-stone-700 border-stone-200 hover:border-crimson'} border flex items-center justify-center shrink-0 cursor-pointer">
        ${IS_LISTENING ? ICONS.stop : ICONS.mic}
      </button>
      <input id="aiQ" placeholder="Type or speak in input box..." class="flex-1 px-3.5 py-2.5 text-sm bg-white border border-stone-200 rounded-full focus:outline-none focus:border-crimson" onkeydown="if(event.key==='Enter') askAI()" />
      <button onclick="askAI()" class="px-4 py-2.5 rounded-full bg-crimson text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">${ICONS.send}<span>Send</span></button>
    </div>
  `;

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
  if (nextBox && existingText) nextBox.value = existingText;

  VOICE_REC.onresult = (e) => {
    let transcript = '';
    for (let i = 0; i < e.results.length; i++) {
      transcript += e.results[i][0].transcript + ' ';
    }
    const combined = [existingText, transcript.trim()].filter(Boolean).join(' ').trim();
    const box = document.getElementById('aiQ');
    if (box) box.value = combined;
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
      STATE.chat.push({ role: 'ai', text: res.message || 'Could not process request.' });
    }
  } catch (e) {
    STATE.chat.pop();
    STATE.chat.push({ role: 'ai', text: 'Network error. Please try again.' });
  }
  STATE.busy = false;
  render();
}
