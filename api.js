const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby7CvtOC7Ho2nGxwmnZiaXUkHBQ3BaSWcfSyAkimXYZaf8vj8E8auzBbdfZhul7v2UO/exec';
const VERIFIED_CLIENT_ID = '31856310794-bs4ujmvpgbgkqmmvmruulodvlh4g10e3.apps.googleusercontent.com';

const CACHE_KEY = 'vivah_split_cache';
const QUEUE_KEY = 'vivah_split_queue';
const TOKEN_KEY = 'vivah_split_token';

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

function launchGoogleOAuthPopup() {
  const statusEl = document.getElementById('loginStatus');
  const authUrl =
    'https://accounts.google.com/o/oauth2/v2/auth' +
    '?client_id=' + encodeURIComponent(VERIFIED_CLIENT_ID) +
    '&redirect_uri=' + encodeURIComponent(window.location.origin + '/') +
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
        const hash = popup.location.hash.substring(1);
        const params = new URLSearchParams(hash);
        const idToken = params.get('id_token');
        const accessToken = params.get('access_token');
        popup.close();
        clearInterval(timer);

        if (idToken) {
          STATE.idToken = idToken;
          localStorage.setItem(TOKEN_KEY, idToken);
          document.getElementById('googleBtnWrap').innerHTML = '<div class="spinner"></div>';
          statusEl.innerText = 'Verifying family access...';
          refreshFromServer(true, true);
        } else if (accessToken) {
          fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: 'Bearer ' + accessToken }
          }).then(r => r.json()).then(info => {
            if (info && info.email) {
              STATE.idToken = JSON.stringify({ email: info.email, name: info.name, picture: info.picture });
              localStorage.setItem(TOKEN_KEY, STATE.idToken);
              refreshFromServer(true, true);
            }
          });
        }
      }
    } catch (e) {}
  }, 300);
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
