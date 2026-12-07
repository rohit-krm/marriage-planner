const LANG_STRINGS = {
  HI: {
    appName: 'विवाह 2026',
    workspace: 'परिवार कार्यक्षेत्र',
    menu: 'मेन्यू',
    recordsAdmin: 'हिसाब और एडमिन',
    projects: 'प्रोजेक्ट्स',
    byDate: 'तारीख अनुसार',
    agreed: 'सहमति सूची',
    groupChat: 'परिवार चैट',
    invites: 'निमंत्रण',
    aiHelper: 'AI सहायक',
    moneyLedger: 'पैसों का हिसाब',
    usersAccess: 'सदस्य और अनुमति',
    myLogs: 'मेरी गतिविधि',
    printReport: 'रिपोर्ट प्रिंट',
    driveBackup: 'ड्राइव बैकअप',
    liveSynced: 'लाइव जुड़ा है',
    offline: 'ऑफ़लाइन',
    fontSize: 'फ़ॉन्ट आकार',
    languageLabel: 'भाषा (हिंदी / Hinglish)',
    setPin: '4-अंकों का पिन सेट करें',
    signOut: 'लॉग आउट',
    weddingProjects: 'शादी के मुख्य प्रोजेक्ट्स',
    projectsSub: 'काम, तारीख और परिवार की राय देखने के लिए चुनें',
    newProject: '+ नया प्रोजेक्ट',
    addTask: '+ नया काम',
    backProjects: 'सभी प्रोजेक्ट्स',
    saveNotes: 'नोट्स सहेजें',
    agree: 'सहमत',
    disagree: 'असहमत',
    done: 'पूर्ण',
    reopen: 'फिर खोलें',
    edit: 'बदलें',
    share: 'शेयर',
    post: 'भेजें',
    newestFirst: 'नया पहले',
    oldestFirst: 'पुराना पहले',
    clearChat: 'चैट साफ़ करें',
    typeOrSpeak: 'लिखें या माइक दबाकर बोलें...',
    groupPlaceholder: 'परिवार ग्रुप में संदेश लिखें...',
    aiRemindGroup: 'AI अपडेट ग्रुप में डालें'
  },
  HINGLISH: {
    appName: 'Vivah 2026',
    workspace: 'Parivar Workspace',
    menu: 'Menu',
    recordsAdmin: 'Hisab & Admin',
    projects: 'Projects',
    byDate: 'Tarikh Anusar',
    agreed: 'Agreed List',
    groupChat: 'Parivar Chat',
    invites: 'Nimantran',
    aiHelper: 'AI Sahayak',
    moneyLedger: 'Money Hisab',
    usersAccess: 'Members & Access',
    myLogs: 'Meri Activity',
    printReport: 'Print Report',
    driveBackup: 'Drive Backup',
    liveSynced: 'Live Synced',
    offline: 'Offline',
    fontSize: 'Font Size',
    languageLabel: 'Bhasha (हिंदी / Hinglish)',
    setPin: '4-Digit PIN Set Karein',
    signOut: 'Logout',
    weddingProjects: 'Shaadi Ke Projects',
    projectsSub: 'Kaam, tarikh aur parivar ki rai dekhne ke liye chunein',
    newProject: '+ Naya Project',
    addTask: '+ Naya Kaam',
    backProjects: 'Sabhi Projects',
    saveNotes: 'Notes Save Karein',
    agree: 'Sahmat',
    disagree: 'Asahmat',
    done: 'Done',
    reopen: 'Reopen',
    edit: 'Edit',
    share: 'Share',
    post: 'Bhejein',
    newestFirst: 'Naya Pehle',
    oldestFirst: 'Purana Pehle',
    clearChat: 'Chat Clear Karein',
    typeOrSpeak: 'Likhein ya mic dabakar bolein...',
    groupPlaceholder: 'Parivar group me message likhein...',
    aiRemindGroup: 'AI Update Group Me Dalein'
  }
};

function tStr(key) {
  const lang = STATE.lang || 'HI';
  return (LANG_STRINGS[lang] && LANG_STRINGS[lang][key]) || LANG_STRINGS.HI[key] || key;
}

function toggleAppLanguage() {
  STATE.lang = STATE.lang === 'HI' ? 'HINGLISH' : 'HI';
  localStorage.setItem('vivah_lang_pref', STATE.lang);
  applyStaticTranslations();
  render();
}

function applyStaticTranslations() {
  const map = [
    ['headerAppName', 'appName'],
    ['drawerTitle', 'appName'],
    ['drawerSub', 'workspace'],
    ['lblMenu', 'menu'],
    ['lblAdmin', 'recordsAdmin'],
    ['txtNavProjects', 'projects'],
    ['txtNavTimeline', 'byDate'],
    ['txtNavAgreed', 'agreed'],
    ['txtNavGroup', 'groupChat'],
    ['txtNavInvites', 'invites'],
    ['txtNavAi', 'aiHelper'],
    ['txtNavFinance', 'moneyLedger'],
    ['txtNavUsers', 'usersAccess'],
    ['txtNavLogs', 'myLogs'],
    ['txtNavPrint', 'printReport'],
    ['txtNavBackup', 'driveBackup'],
    ['txtTabProjects', 'projects'],
    ['txtTabGroup', 'groupChat'],
    ['txtTabAgreed', 'agreed'],
    ['txtTabAi', 'aiHelper'],
    ['lblFontSize', 'fontSize'],
    ['lblLangSwitch', 'languageLabel'],
    ['txtMenuPin', 'setPin'],
    ['txtLogout', 'signOut']
  ];
  map.forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (el) el.innerText = tStr(key);
  });
  const langPill = document.getElementById('langCurrentPill');
  if (langPill) langPill.innerText = STATE.lang === 'HI' ? 'हिंदी' : 'Hinglish';
}
