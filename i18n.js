const LANG_STRINGS = {
  HI: {
    appName: 'विवाह 2026',
    workspace: 'परिवार कार्यक्षेत्र',
    menu: 'मेन्यू',
    recordsAdmin: 'हिसाब और रिकॉर्ड',
    home: 'होम',
    projects: 'प्रोजेक्ट्स',
    pendingPlan: 'बाकी प्लानिंग',
    approvedPlan: 'पक्की प्लानिंग',
    byDate: 'तारीख अनुसार',
    invites: 'निमंत्रण',
    moneyLedger: 'पैसों का हिसाब',
    usersAccess: 'सदस्य और अनुमति',
    activityLog: 'गतिविधि',
    printReport: 'रिपोर्ट प्रिंट',
    driveBackup: 'ड्राइव बैकअप',
    liveSynced: 'लाइव जुड़ा है',
    offline: 'ऑफ़लाइन',
    fontSize: 'फ़ॉन्ट आकार',
    languageLabel: 'भाषा',
    setPin: '4-अंकों का पिन सेट करें',
    signOut: 'लॉग आउट',
    weddingProjects: 'शादी के प्रोजेक्ट्स',
    projectsSub: 'काम और तारीख देखने के लिए चुनें',
    newProject: '+ नया प्रोजेक्ट',
    addTask: '+ नया काम',
    backProjects: 'सभी प्रोजेक्ट्स',
    saveNotes: 'नोट्स सहेजें',
    goodOption: 'सही है',
    needsChange: 'सुधार करें',
    skipOption: 'छोड़ें',
    edit: 'बदलें',
    post: 'भेजें',
    allUsers: 'सभी सदस्य',
    onlyMine: 'सिर्फ़ मेरी'
  },
  HINGLISH: {
    appName: 'Vivah 2026',
    workspace: 'Parivar Workspace',
    menu: 'Menu',
    recordsAdmin: 'Hisab & Record',
    home: 'Home',
    projects: 'Projects',
    pendingPlan: 'Baki Planning',
    approvedPlan: 'Pakki Planning',
    byDate: 'Tarikh Anusar',
    invites: 'Nimantran',
    moneyLedger: 'Money Hisab',
    usersAccess: 'Members & Access',
    activityLog: 'Activity',
    printReport: 'Print Report',
    driveBackup: 'Drive Backup',
    liveSynced: 'Live Synced',
    offline: 'Offline',
    fontSize: 'Font Size',
    languageLabel: 'Bhasha',
    setPin: '4-Digit PIN Set Karein',
    signOut: 'Logout',
    weddingProjects: 'Shaadi Ke Projects',
    projectsSub: 'Kaam aur tarikh dekhne ke liye chunein',
    newProject: '+ Naya Project',
    addTask: '+ Naya Kaam',
    backProjects: 'Sabhi Projects',
    saveNotes: 'Notes Save Karein',
    goodOption: 'Sahi Hai',
    needsChange: 'Sudhar Karein',
    skipOption: 'Chhodein',
    edit: 'Badlein',
    post: 'Bhejein',
    allUsers: 'Sabhi Log',
    onlyMine: 'Sirf Meri'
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
    ['txtNavHome', 'home'],
    ['txtNavProjects', 'projects'],
    ['txtNavPendingPlan', 'pendingPlan'],
    ['txtNavApprovedPlan', 'approvedPlan'],
    ['txtNavTimeline', 'byDate'],
    ['txtNavInvites', 'invites'],
    ['txtNavFinance', 'moneyLedger'],
    ['txtNavUsers', 'usersAccess'],
    ['txtNavLogs', 'activityLog'],
    ['txtNavPrint', 'printReport'],
    ['txtNavBackup', 'driveBackup'],
    ['txtTabHome', 'home'],
    ['txtTabPending', 'pendingPlan'],
    ['txtTabApproved', 'approvedPlan'],
    ['txtTabInvites', 'invites'],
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
